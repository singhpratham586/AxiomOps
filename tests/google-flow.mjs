// Offline integration test. Uses in-memory PostgreSQL, real signature checks,
// a new signing key for each process, and a fail-closed fetch stub.
import { PGlite } from '@electric-sql/pglite'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import { URI } from 'otpauth'
import { current, sign } from '../live/auth.mjs'
import { factorAction } from '../live/mfa.mjs'
import { digest, snapshot } from '../live/db.mjs'

let stage = 'initialization'
const originalFetch = globalThis.fetch
delete process.env.DATABASE_URL
process.env.AXIOM_KEY = randomBytes(32).toString('hex')
process.env.GOOGLE_CLIENT_ID = '111111-offline.apps.googleusercontent.com'
process.env.GOOGLE_WORKSPACE_DOMAINS = 'Example.org, partner.example'
process.env.GOOGLE_ALLOW_PERSONAL = 'true'

// Only translate tagged SQL placeholders; all statements, grants, constraints,
// transactions and rollbacks execute inside PostgreSQL.
function queryFor(conn) {
  return async (strings, ...values) => {
    const query = strings.reduce((sql, part, i) => sql + '$' + i + part)
    const { rows, affectedRows } = await conn.query(query, values)
    rows.count = affectedRows
    return rows
  }
}

async function run() {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const key = { ...(await exportJWK(publicKey)), kid: 'ephemeral', alg: 'RS256', use: 'sig' }
  let requests = 0
  globalThis.fetch = async (url) => {
    assert.equal(String(url), 'https://www.googleapis.com/oauth2/v3/certs')
    requests++
    return Response.json({ keys: [key] })
  }
  const { googleStart, googleFinish, identityCookie } = await import('../live/google.mjs')
  const db = new PGlite()
  const sql = queryFor(db)
  sql.begin = (fn) => db.transaction((tx) => fn(queryFor(tx)))
  const absent = digest('')
  const ip = 'offline'
  const managed = { sub: 'managed', email: 'ops@example.org', hd: 'example.org' }
  const gmail = { sub: 'personal', email: 'operator@gmail.com' }

  async function issue(profile, config) {
    return new SignJWT({ nonce: config.nonce, email_verified: true, ...profile })
      .setProtectedHeader({ alg: 'RS256', kid: key.kid })
      .setIssuer('https://accounts.google.com')
      .setAudience(config.clientId)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey)
  }
  async function challenge(profile, session = absent, params = {}) {
    const { key: requestKey, config } = await googleStart(sql, params, session, ip)
    const credential = await issue(profile, config)
    const cookie = identityCookie(requestKey).split(';')[0]
    return async (factor, requestSession = session) =>
      digest(await googleFinish(sql, { credential, factor }, requestSession, ip, cookie))
  }

  try {
    stage = 'schema and application role'
    await db.exec('create role axiom_api login')
    for (const file of ['schema', 'mfa', 'google']) {
      const script = await readFile(new URL('../live/' + file + '.sql', import.meta.url), 'utf8')
      await db.exec(script)
    }
    await db.exec('set role axiom_api')

    stage = 'managed registration, cookie binding and nonce consumption'
    const first = await challenge(managed)
    await assert.rejects(first(undefined, digest('different session')), { status: 401 })
    const session = await first()
    const account = await current(sql, session)
    assert(account.ssoRecent && !account.hasPassword && !account.mfa && account.google === managed.email)
    const team = (await snapshot(sql, account)).workspace
    assert.equal(team.role, 'Owner')
    await assert.rejects(first(), { status: 401 })

    stage = 'authenticator enrollment and session revocation'
    const oldSession = await (await challenge(managed))()
    const setup = await factorAction(sql, account, session, { action: 'mfaBegin' })
    const otp = URI.parse(setup.uri)
    const enrolled = await factorAction(sql, account, session, {
      action: 'mfaConfirm',
      factor: otp.generate(),
    })
    await assert.rejects(current(sql, oldSession), { status: 401 })
    assert.equal(enrolled.backupCodes.length, 8)

    stage = 'MFA is required on every new SSO session'
    const retry = await challenge(managed)
    await assert.rejects(retry(), { status: 428 })
    const login = await retry(enrolled.backupCodes[0])
    const returning = await current(sql, login)
    assert(returning.id === account.id && returning.mfa && returning.ssoRecent)
    assert.equal((await snapshot(sql, returning)).workspace.id, team.id)
    await assert.rejects(retry(enrolled.backupCodes[1]), { status: 401 })
    const once = await challenge(managed)
    await assert.rejects(once(enrolled.backupCodes[0]), { status: 400 })
    const last = await once(enrolled.backupCodes[1])
    assert.equal((await current(sql, last)).id, account.id)

    stage = 'MFA removal requires recent Google sign-in and an unused factor'
    const disable = { action: 'mfaDisable', factor: enrolled.backupCodes[2] }
    const stale = digest('older Google sign-in')
    await sql`insert into ops.sessions(digest,account,expires,sso_at)
      values(${stale},${account.id},now()+interval '1 hour',now()-interval '6 minutes')`
    await assert.rejects(factorAction(sql, await current(sql, stale), stale, disable), { status: 403 })
    await assert.rejects(
      factorAction(sql, returning, login, { ...disable, factor: enrolled.backupCodes[0] }),
      { status: 400 }
    )
    assert((await current(sql, login)).mfa)
    assert.deepEqual(await factorAction(sql, returning, login, disable), { mfa: false })
    assert(!(await current(sql, login)).mfa)
    await assert.rejects(current(sql, stale), { status: 401 })
    await assert.rejects(current(sql, session), { status: 401 })
    await assert.rejects(current(sql, last), { status: 401 })
    const [removed] = await sql`select mfa_secret is null and mfa_last is null and
      cardinality(mfa_codes)=0 as cleared from ops.users where id=${account.id}`
    assert(removed.cleared)

    stage = 'Google sign-in without a factor after removal'
    const after = await current(sql, await (await challenge(managed))())
    assert(after.id === account.id && after.ssoRecent && !after.mfa)
    assert.equal((await snapshot(sql, after)).workspace.id, team.id)

    stage = 'password account linking and preservation of workspace ownership'
    const password = randomBytes(16).toString('hex')
    const original = await sign(
      sql,
      { action: 'register', name: 'Existing', username: 'original', password },
      ip,
      absent
    )
    const local = digest(original.session)
    const link = { link: true, currentPassword: password }
    await assert.rejects(
      challenge(managed, local, { ...link, currentPassword: randomBytes(16).toString('hex') }),
      { status: 400 }
    )
    const conflict = await challenge(managed, local, link)
    await assert.rejects(conflict(), { status: 409 })
    const distinct = { ...managed, sub: 'another-subject' }
    const confirm = await challenge(distinct, local, link)
    const linked = await current(sql, await confirm())
    assert(
      linked.hasPassword &&
        linked.google === managed.email &&
        linked.id === original.user.id &&
        linked.id !== account.id
    )
    await assert.rejects(current(sql, local), { status: 401 })
    assert.equal((await snapshot(sql, linked)).workspace.id, original.workspace)
    await assert.rejects(snapshot(sql, linked, team.id), { status: 403 })
    const next = await current(sql, await (await challenge(distinct))())
    assert.equal(next.id, linked.id)

    stage = 'verified Gmail alongside an allowlisted Workspace'
    const personal = await current(sql, await (await challenge(gmail))())
    assert(personal.google === gmail.email && personal.ssoRecent && !personal.hasPassword)
    assert.equal((await current(sql, await (await challenge(gmail))())).id, personal.id)
    const partner = await challenge({ sub: 'partner', hd: 'partner.example', email: 'test@partner.example' })
    assert.equal((await current(sql, await partner())).google, 'test@partner.example')

    stage = 'unverified, unmanaged third-party and non-allowlisted identities'
    for (const profile of [
      { ...gmail, email_verified: false },
      { sub: 'unmanaged', email: 'someone@example.org' },
      { sub: 'suffix', email: 'person@notgmail.com' },
      { sub: 'googlemail', email: 'operator@googlemail.com' },
      { ...managed, hd: 'blocked.example' },
      { ...gmail, hd: 'blocked.example' },
    ]) {
      const denied = await challenge(profile)
      await assert.rejects(denied(), { status: 403 })
    }
    if (process.argv.includes('--browser')) {
      stage = 'offline browser sign-in'
      const { testGoogleBrowser } = await import('./google-browser.mjs')
      await testGoogleBrowser(sql, issue, (value) => {
        stage = value
      })
    }
    process.env.GOOGLE_ALLOW_PERSONAL = 'false'
    await assert.rejects((await challenge(gmail))(), { status: 403 })
    assert.equal((await current(sql, await (await challenge(distinct))())).id, linked.id)
    assert(requests > 0)
    console.log(
      'Offline Google flow passed with a temporary PostgreSQL database and ephemeral issuer keys. Workspace allowlist, personal Gmail, linking, session revocation, MFA, replay checks, removal and subsequent sign-in verified.'
    )
  } finally {
    await db.close()
  }
}

try {
  await run()
} catch {
  // SQL errors and assertion failures can include parameter values or tokens.
  console.error('Offline Google flow failed during ' + stage + '.')
  process.exitCode = 1
} finally {
  globalThis.fetch = originalFetch
}
