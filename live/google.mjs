import { createRemoteJWKSet, jwtVerify } from 'jose'
import { Fault, check, token, digest, limit, makeWorkspace } from './db.mjs'
import { passwordMatches, current, secure } from './auth.mjs'
import { enforceFactor } from './mfa.mjs'

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const client = () => process.env.GOOGLE_CLIENT_ID?.trim()
export function googleConfig() {
  const configured = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(client() || '')
  return {
    configured,
    workspaceOnly: process.env.GOOGLE_ALLOW_PERSONAL !== 'true',
  }
}
const cookieName = () => (secure() ? '__Host-axiom_identity' : 'axiom_identity')
export const identityCookie = (value) =>
  cookieName() +
  '=' +
  value +
  '; Max-Age=' +
  (value ? 600 : 0) +
  '; HttpOnly; SameSite=Strict; Path=/' +
  (secure() ? '; Secure' : '')

export async function checkedClaims(credential, nonce, clientId, keys = jwks) {
  check(
    typeof credential === 'string' && credential.length < 10000 && nonce && clientId,
    'Invalid sign-in response.',
    400
  )
  let payload
  try {
    const verified = await jwtVerify(credential, keys, {
      algorithms: ['RS256'],
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: clientId,
      requiredClaims: ['sub', 'nonce', 'exp', 'iat', 'email', 'email_verified'],
      maxTokenAge: '10m',
      clockTolerance: 5,
    })
    payload = verified.payload
  } catch {
    throw new Fault('Google could not verify this sign-in. Start again.', 401)
  }
  const { sub, email, hd, azp } = payload
  check(
    payload.nonce === nonce &&
      (!azp || azp === clientId) &&
      typeof sub === 'string' &&
      sub.length > 0 &&
      sub.length < 256,
    'Sign-in challenge mismatch. Start again.',
    401
  )
  check(
    payload.email_verified === true && typeof email === 'string' && email.length <= 320,
    'Use a verified Google account.',
    403
  )
  const domains = (process.env.GOOGLE_WORKSPACE_DOMAINS || '')
    .split(',')
    .map((s) => s.toLowerCase().trim())
    .filter(Boolean)
  // A Workspace account must always pass the hosted-domain policy, even when
  // consumer Gmail is enabled. Non-Gmail consumer Google accounts are excluded.
  if (hd !== undefined) {
    check(typeof hd === 'string' && !!hd.trim(), 'Invalid Google hosted domain.', 403)
    if (domains.length)
      check(domains.includes(hd.toLowerCase()), 'Your Workspace domain is not enabled for this service.', 403)
  } else {
    check(!googleConfig().workspaceOnly, 'Use a managed Google Workspace account.', 403)
    check(
      /^[^@\s]+@gmail\.com$/i.test(email),
      'Use a personal Gmail or managed Google Workspace account.',
      403
    )
  }
  return {
    sub,
    email,
    name:
      String(payload.name || email.split('@')[0])
        .trim()
        .slice(0, 50) || 'Google user',
  }
}

export async function googleStart(sql, p, session, ip) {
  check(googleConfig().configured, 'Google sign-in is not configured.', 503)
  await limit(sql, 'oidc-start:' + ip, 45, 900)
  let uid = null,
    hash
  if (p.link === true) {
    const user = await current(sql, session)
    uid = user.id
    await limit(sql, 'security:' + uid, 15, 600)
    if (p.factor) await limit(sql, 'factor:' + uid, 10, 600)
    const [old] = await sql`select password_hash from ops.users where id=${uid}`
    hash = old?.password_hash
    check(hash && (await passwordMatches(p.currentPassword, hash)), 'Incorrect current password.')
  }
  const key = token(),
    nonce = token()
  await sql.begin(async (tx) => {
    if (uid) {
      const [row] = await tx`select * from ops.users where id=${uid} for update`
      check(!row.google_sub && row.password_hash === hash, 'Account changed. Sign in again.', 409)
      await enforceFactor(tx, row, p.factor)
    }
    await tx`delete from ops.identity_requests where expires<=now()`
    await tx`insert into ops.identity_requests(digest,nonce,session_hash,linking,expires)
      values(${digest(key)},${nonce},${session},${uid},now()+interval '10 minutes')`
  })
  return { key, config: { nonce, clientId: client(), ...googleConfig() } }
}

export async function googleFinish(sql, p, session, ip, cookies) {
  check(googleConfig().configured, 'Google sign-in is not configured.', 503)
  const key = cookies
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(cookieName() + '='))
    ?.slice(cookieName().length + 1)
  const expired = 'Google sign-in expired. Start again.'
  check(key, expired, 401)
  await limit(sql, 'oidc-login:' + ip, 40, 900)
  const hash = digest(key)
  const [request] =
    await sql`select * from ops.identity_requests where digest=${hash} and session_hash=${session} and expires>now()`
  check(request, expired, 401)
  const profile = await checkedClaims(p.credential, request.nonce, client())
  const [existing] = await sql`select id from ops.users where google_sub=${profile.sub}`
  if (existing && p.factor) await limit(sql, 'factor:' + existing.id, 10, 600)
  if (!existing && !request.linking) await limit(sql, 'new:' + ip, 8, 3600)
  const next = token()
  await sql.begin(async (tx) => {
    // Missing or invalid MFA rolls this back. A successful token consumes the nonce.
    const used = await tx`delete from ops.identity_requests where digest=${hash} and expires>now()`
    check(used.count === 1, expired, 401)
    const [match] = await tx`select * from ops.users where google_sub=${profile.sub} for update`
    let uid
    if (request.linking) {
      check(!match, 'This Google identity is already linked to an account.', 409)
      uid = request.linking
      const [locked] = await tx`select id from ops.users where id=${uid} and google_sub is null for update`
      check(locked && (await current(tx, session)).id === uid, 'Sign in again to link an account.', 401)
      await tx`update ops.users set google_sub=${profile.sub},google_email=${profile.email} where id=${uid}`
      await tx`delete from ops.sessions where account=${uid}`
    } else if (match) {
      await enforceFactor(tx, match, p.factor)
      uid = match.id
      await tx`update ops.users set google_email=${profile.email} where id=${uid}`
    } else {
      // Never auto-link to a password account by display name, username or email.
      const username = 'g_' + token().slice(0, 14).toLowerCase()
      const [u] = await tx`insert into ops.users(name,username,google_sub,google_email)
        values(${profile.name},${username},${profile.sub},${profile.email}) on conflict do nothing returning id,username`
      check(u, 'Concurrent registration. Please sign in again.', 409)
      uid = u.id
      await makeWorkspace(tx, u, profile.name + '’s team')
    }
    await tx`delete from ops.sessions where digest=${session}`
    await tx`insert into ops.sessions(digest,account,expires,sso_at) values(${digest(next)},${uid},now()+interval '12 hours',now())`
  })
  return next
}
