import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { digest, token, check, field, limit, makeWorkspace } from './db.mjs'
import { enforceFactor } from './mfa.mjs'
const derive = promisify(scrypt)
async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const bytes = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
  return salt + ':' + bytes.toString('hex')
}
function verifyPassword(value) {
  check(
    typeof value === 'string' && value.length >= 12 && value.length <= 128 && value.trim().length >= 12,
    'Use a password with 12–128 characters.'
  )
  return value
}
function equal(a, b) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
}
export async function passwordMatches(value, stored) {
  const calculated = await passwordHash(verifyPassword(value), stored?.split(':')[0])
  return Boolean(stored) && equal(calculated, stored)
}
function identify({ id, username, name, mfa, has_password, google_email, sso_recent }) {
  return {
    id,
    username,
    name,
    mfa: !!mfa,
    google: google_email || null,
    hasPassword: !!has_password,
    ssoRecent: !!sso_recent,
  }
}
export const secure = () =>
  !!process.env.VERCEL || process.env.NODE_ENV === 'production' || !!process.env.AXIOM_HTTPS
export const cookieName = () => (secure() ? '__Host-axiom_session' : 'axiom_session')
export function cookie(value) {
  return (
    cookieName() +
    '=' +
    value +
    '; Path=/; Max-Age=' +
    (value ? 43200 : 0) +
    '; HttpOnly; SameSite=Lax' +
    (secure() ? '; Secure' : '')
  )
}
export function sessionDigest(req) {
  const raw = req.headers.cookie
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(cookieName() + '='))
    ?.slice(cookieName().length + 1)
  return digest(raw || '')
}
export async function current(sql, session) {
  const [row] = await sql`select u.id,u.username,u.name,u.google_email,u.mfa_secret is not null as mfa,
       u.password_hash is not null as has_password, s.sso_at > now() - interval '5 minutes' as sso_recent
       from ops.sessions s join ops.users u on u.id=s.account where s.digest=${session} and s.expires>now()`
  check(row, 'Please sign in to continue.', 401)
  return identify(row)
}
export async function sign(sql, p, ip, session) {
  const signup = p.action === 'register',
    reset = p.action === 'recover',
    change = p.action === 'changePassword'
  const currentUser = change ? await current(sql, session) : null
  const username = currentUser?.username || field(p.username, 'Username', 32, 3).toLowerCase()
  check(/^[a-z0-9_-]+$/.test(username), 'Use letters, numbers, underscores and hyphens only.')
  await limit(sql, 'identity:' + ip, 40, 900)
  await limit(sql, 'identity:' + ip + ':' + username, 10, 900)
  if (signup) await limit(sql, 'new:' + ip, 8, 3600)
  const password = verifyPassword(p.password)
  const code = signup || reset || change ? token() : null
  const id = token()
  let account, original
  if (!signup) {
    const [row] = await sql`select id,password_hash,recovery_hash from ops.users where username=${username}`
    if (reset) {
      const attempt = digest(field(p.recoveryCode, 'Recovery code', 100))
      check(
        row?.password_hash && row.recovery_hash && equal(attempt, row.recovery_hash),
        'Invalid username or recovery code.',
        401
      )
    } else {
      check(
        await passwordMatches(change ? p.currentPassword : password, row?.password_hash),
        'Invalid username or password.',
        401
      )
    }
    original = row
    if (p.factor) await limit(sql, 'factor:' + row.id, 10, 600)
  }
  const hash = code ? await passwordHash(password) : null
  const workspace = await sql.begin(async (tx) => {
    let workspace
    if (signup) {
      const name = field(p.name, 'Display name', 50)
      const [row] =
        await tx`insert into ops.users(name,username,password_hash,recovery_hash) values(${name},${username},${hash},${digest(code)}) on conflict do nothing returning id,name,username`
      check(row, 'This username is unavailable.', 409)
      account = identify({ ...row, has_password: true })
      workspace = await makeWorkspace(tx, account, name + '’s team')
    } else {
      const [latest] = await tx`select * from ops.users where id=${original.id} for update`
      check(
        latest?.password_hash === original.password_hash &&
          (!reset || latest.recovery_hash === original.recovery_hash),
        'Account changed. Please sign in again.',
        401
      )
      if (change) {
        const active = await current(tx, session)
        check(active.id === latest.id, 'Please sign in again.', 401)
      }
      await enforceFactor(tx, latest, p.factor)
      account = identify({ ...latest, mfa: !!latest.mfa_secret, has_password: true })
      if (code) {
        await tx`update ops.users set password_hash=${hash},recovery_hash=${digest(code)},
          mfa_pending=null,mfa_pending_until=null,mfa_pending_session=null where id=${account.id}`
        await tx`delete from ops.sessions where account=${account.id}`
      }
    }
    await tx`delete from ops.sessions where digest=${session}`
    await tx`insert into ops.sessions(digest,account,expires) values(${digest(id)},${account.id},now()+interval '12 hours')`
    return workspace
  })
  return { user: account, session: id, workspace, recoveryCode: code }
}
