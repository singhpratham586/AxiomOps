import { randomBytes } from 'node:crypto'
import { Secret, TOTP } from 'otpauth'
import { check, digest, limit, protect, reveal } from './db.mjs'
import { passwordMatches } from './auth.mjs'

const invalid = 'Invalid or already used code. Try a fresh authenticator code or an unused backup code.'
const scope = (id) => 'axiomops:totp:v1:' + id
const backupHash = (id, code) => digest('axiomops:backup:v1:' + id + ':' + code)

function authenticator(username, secret) {
  return new TOTP({
    issuer: 'AxiomOps',
    label: username,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  })
}

function readFactor(value) {
  check(value != null && value !== '', 'Enter your authenticator code or a backup code.', 428)
  check(typeof value === 'string' && value.length <= 40, invalid)
  return value.replace(/[\s-]/g, '').toUpperCase()
}

function counter(user, encrypted, code, last = null) {
  check(/^\d{6}$/.test(code), invalid)
  const secret = reveal(encrypted, scope(user.id))
  const otp = authenticator(user.username, secret)
  const timestamp = Date.now()
  const delta = otp.validate({ token: code, timestamp, window: 1, afterCounter: last })
  check(delta !== null, invalid)
  return otp.counter({ timestamp }) + delta
}

// Run after the caller locks the user FOR UPDATE and inside the same transaction
// that issues a session. A rollback leaves the factor available for a retry.
export async function enforceFactor(tx, row, value) {
  if (row.mfa_secret === null) return
  check(row.mfa_secret && row.mfa_last != null, 'Missing account security settings.', 503)
  const code = readFactor(value)
  if (/^[A-F0-9]{16}$/.test(code)) {
    const hash = backupHash(row.id, code)
    const used = await tx`update ops.users set mfa_codes=array_remove(mfa_codes,${hash}::text)
      where id=${row.id} and mfa_secret=${row.mfa_secret} and ${hash}::text=any(mfa_codes)`
    check(used.count === 1, invalid)
    return
  }
  const tick = counter(row, row.mfa_secret, code, Number(row.mfa_last))
  const used = await tx`update ops.users set mfa_last=${tick}
    where id=${row.id} and mfa_secret=${row.mfa_secret} and mfa_last<${tick}`
  check(used.count === 1, invalid)
}

function issueBackupCodes(id) {
  const raw = Array.from({ length: 8 }, () => randomBytes(8).toString('hex').toUpperCase())
  return {
    hashes: raw.map((code) => backupHash(id, code)),
    backupCodes: raw.map((code) => code.match(/.{4}/g).join('-')),
  }
}

export async function factorAction(sql, user, session, p) {
  const { id } = user
  const { action } = p
  check(['mfaBegin', 'mfaConfirm', 'mfaDisable', 'mfaRefresh'].includes(action), 'Unknown security action.')
  await limit(sql, 'security:' + id, 15, 600)
  if (p.factor) await limit(sql, 'factor:' + id, 10, 600)
  const confirm = action === 'mfaConfirm'
  let previous
  if (!confirm) {
    // Keep the password KDF outside the transaction. Recheck the hash under lock.
    const [row] = await sql`select password_hash from ops.users where id=${id}`
    check(row, 'Please sign in again.', 401)
    previous = row.password_hash
    if (previous !== null)
      check(await passwordMatches(p.currentPassword, previous), 'Incorrect current password.')
  }
  return sql.begin(async (tx) => {
    const [row] = await tx`select *,mfa_pending_until > clock_timestamp() as pending_valid
      from ops.users where id=${id} for update`
    const [active] = await tx`select sso_at>clock_timestamp()-interval '5 minutes' as recent
      from ops.sessions where account=${id} and digest=${session} and expires>clock_timestamp()`
    check(row && active, 'Please sign in again.', 401)
    if (!confirm) {
      check(row.password_hash === previous, 'Account changed. Sign in again.', 401)
      check(
        previous !== null || active.recent,
        'Sign in again with SSO before changing your security settings.',
        403
      )
    }

    if (action === 'mfaBegin') {
      check(!row.mfa_secret, 'An authenticator is already enabled.', 409)
      const otp = authenticator(row.username, new Secret({ size: 20 }))
      const secret = otp.secret.base32
      const encrypted = protect(secret, scope(id))
      await tx`update ops.users set mfa_pending=${encrypted}, mfa_pending_session=${session},
        mfa_pending_until=clock_timestamp()+interval '10 minutes' where id=${id}`
      return { uri: otp.toString(), secret }
    }
    if (confirm) {
      check(
        !row.mfa_secret && row.mfa_pending && row.pending_valid && row.mfa_pending_session === session,
        'Authenticator setup expired or changed. Start again.',
        409
      )
      const tick = counter(row, row.mfa_pending, readFactor(p.factor))
      await tx`update ops.users set mfa_secret=mfa_pending,mfa_last=${tick},
        mfa_pending=null,mfa_pending_until=null,mfa_pending_session=null where id=${id}`
    } else {
      check(row.mfa_secret, 'Enable an authenticator first.', 409)
      await enforceFactor(tx, row, p.factor)
    }
    await tx`delete from ops.sessions where account=${id} and digest<>${session}`
    if (action === 'mfaDisable') {
      await tx`update ops.users set mfa_secret=null,mfa_last=null,mfa_codes='{}'::text[] where id=${id}`
      return { mfa: false }
    }
    const { hashes, backupCodes } = issueBackupCodes(id)
    await tx`update ops.users set mfa_codes=${hashes}::text[] where id=${id}`
    return { mfa: true, backupCodes }
  })
}
