import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { URI } from 'otpauth'
import { digest } from './db.mjs'
import { sign } from './auth.mjs'
import { enforceFactor, factorAction } from './mfa.mjs'

process.env.AXIOM_KEY = randomBytes(32).toString('hex')
const session = digest('test-session')
const now = 1700000015000

// Simulate a locked user and observe parameterized writes, without a database.
function fixture() {
  const row = {
    id: randomUUID(),
    username: 'alpha',
    password_hash: null,
    mfa_secret: null,
    mfa_last: null,
    mfa_codes: [],
  }
  const state = { active: { recent: true }, sessionsRevoked: 0 }
  const sql = async (parts, ...args) => {
    const q = parts.join('?').replace(/\s+/g, ' ')
    if (q.startsWith('insert into ops.quota')) return [{ hits: 1 }]
    if (q.startsWith('select') && q.includes('from ops.users')) return [{ ...row }]
    if (q.startsWith('select') && q.includes('from ops.sessions')) return [state.active]
    if (q.startsWith('delete from ops.sessions where account=')) {
      state.sessionsRevoked++
      return
    }
    if (q.startsWith('update ops.users set mfa_pending=')) {
      row.mfa_pending = args[0]
      row.mfa_pending_session = args[1]
      row.pending_valid = true
      return
    }
    if (q.startsWith('update ops.users set mfa_secret=mfa_pending')) {
      row.mfa_secret = row.mfa_pending
      row.mfa_pending = null
      row.mfa_last = args[0]
      return
    }
    if (q.startsWith('update ops.users set mfa_last=')) {
      if (row.mfa_last >= args[0]) return { count: 0 }
      row.mfa_last = args[0]
      return { count: 1 }
    }
    if (q.includes('array_remove')) {
      const count = Number(row.mfa_codes.includes(args[0]))
      row.mfa_codes = row.mfa_codes.filter((x) => x !== args[0])
      return { count }
    }
    if (q.startsWith('update ops.users set mfa_codes=')) {
      row.mfa_codes = args[0]
      return
    }
    if (q.startsWith('update ops.users set mfa_secret=null')) {
      row.mfa_secret = null
      row.mfa_codes = []
      row.mfa_last = null
      return
    }
    throw Error('Unexpected query ' + q)
  }
  sql.begin = (fn) => fn(sql)
  const manage = (action, factor) => factorAction(sql, row, session, { action, factor })
  return { sql, row, state, manage }
}

test('enrollment requires fresh SSO and a valid pending session', async () => {
  const { sql, row, state, manage } = fixture()
  state.active.recent = false
  await assert.rejects(manage('mfaBegin'), { status: 403 })
  state.active.recent = true
  const result = await manage('mfaBegin')
  assert.equal(row.mfa_secret, null)
  assert.notEqual(row.mfa_pending, result.secret)
  assert.equal(URI.parse(result.uri).secret.base32, result.secret)
  await assert.rejects(
    factorAction(sql, row, 'another session', { action: 'mfaConfirm', factor: '123456' }),
    { status: 409 }
  )
  row.pending_valid = false
  await assert.rejects(manage('mfaConfirm', '123456'), { status: 409 })
  assert.equal(row.mfa_secret, null)
})

test('TOTP accepts one period of skew, enforces monotonic counters and prevents reuse', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const { sql, row, state, manage } = fixture()
  const otp = URI.parse((await manage('mfaBegin')).uri)
  const code = (step) => otp.generate({ timestamp: now + step * 30000 })
  await manage('mfaConfirm', code(-1))
  assert.equal(state.sessionsRevoked, 1)
  await assert.rejects(enforceFactor(sql, row, null), { status: 428 })
  await assert.rejects(enforceFactor(sql, row, code(-1)), { status: 400 })
  await assert.rejects(enforceFactor(sql, row, code(2)), { status: 400 })
  const stale = { ...row }
  await enforceFactor(sql, row, code(0))
  await assert.rejects(enforceFactor(sql, stale, code(0)), { status: 400 })
  await enforceFactor(sql, row, code(1))
  await assert.rejects(enforceFactor(sql, row, code(0)), { status: 400 })
})

test('backup codes are single-use, hashed and invalidated on rotation or removal', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const { sql, row, state, manage } = fixture()
  const otp = URI.parse((await manage('mfaBegin')).uri)
  const { backupCodes } = await manage('mfaConfirm', otp.generate({ timestamp: now }))
  assert.equal(backupCodes.length, 8)
  assert(row.mfa_codes.every((s) => /^[a-f0-9]{64}$/.test(s)))
  await enforceFactor(sql, row, backupCodes[0].replaceAll('-', ' ').toLowerCase())
  await assert.rejects(enforceFactor(sql, row, backupCodes[0]), { status: 400 })
  const replacement = await manage('mfaRefresh', backupCodes[1])
  await assert.rejects(enforceFactor(sql, row, backupCodes[2]), { status: 400 })
  await manage('mfaDisable', replacement.backupCodes[0])
  assert.equal(state.sessionsRevoked, 3)
  assert.equal(row.mfa_secret, null)
  assert.equal(row.mfa_codes.length, 0)
})

test('password recovery does not bypass an active authenticator', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const { sql, row, manage } = fixture()
  const otp = URI.parse((await manage('mfaBegin')).uri)
  await manage('mfaConfirm', otp.generate({ timestamp: now }))
  const recoveryCode = randomBytes(32).toString('hex')
  row.recovery_hash = digest(recoveryCode)
  row.password_hash = 'existing'
  await assert.rejects(
    sign(
      sql,
      { action: 'recover', username: row.username, password: 'new-test-password', recoveryCode },
      'ip',
      session
    ),
    { status: 428 }
  )
  assert.equal(row.password_hash, 'existing')
})
