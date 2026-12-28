// Opt in by setting BASE_URL to a deployment you control. Creates a QA account.
import { randomBytes } from 'node:crypto'
import { URI } from 'otpauth'

const username = 'qa_' + randomBytes(10).toString('hex')
const password = randomBytes(20).toString('hex')
const newPassword = randomBytes(20).toString('hex')
const cookies = new Set()
let stage = 'setup'
let origin
class TestFailure extends Error {}
function check(ok, message) {
  if (!ok) throw new TestFailure(message)
}

async function call(action, params = {}, cookie = '', expected = 200) {
  stage = action
  const response = await fetch(origin + '/api/ops', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
    headers: { 'Content-Type': 'application/json', Origin: origin, ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify({ action, ...params }),
  })
  const session = response.headers
    .getSetCookie()
    .map((v) => v.split(';')[0])
    .find((v) => /^(?:__Host-)?axiom_session=.+/.test(v))
  if (session) cookies.add(session)
  check(response.status === expected, 'Expected HTTP ' + expected + ', received ' + response.status)
  const data = await response.json()
  if (!response.ok) {
    check(!session && !data.user && !data.workspace, 'Unexpected authenticated response')
  } else if (['register', 'login', 'recover'].includes(action)) {
    check(session && data.user?.username === username, 'Missing account session')
  }
  return { data, session, time: Date.parse(response.headers.get('date')) || Date.now() }
}

async function test() {
  const value = process.env.BASE_URL
  check(URL.canParse(value), 'Set BASE_URL to an AxiomOps origin.')
  const url = new URL(value)
  check(
    (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) &&
      url.pathname === '/' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash,
    'Use an HTTPS or loopback HTTP origin without credentials or path.'
  )
  origin = url.origin
  console.log('Disposable account', username)
  // Ten identity requests in total, including failed sign-ins.
  const credentials = { username, password }
  const registration = await call('register', { ...credentials, name: 'QA Security' })
  const {
    session,
    data: { recoveryCode, user },
  } = registration
  check(!user.mfa && user.hasPassword && recoveryCode, 'Unexpected initial security settings')
  const old = await call('login', credentials)
  const setup = await call('mfaBegin', { currentPassword: password }, session)
  const otp = URI.parse(setup.data.uri)
  check(
    otp.issuer === 'AxiomOps' &&
      otp.label === username &&
      otp.secret.base32 === setup.data.secret &&
      otp.period === 30,
    'Invalid authenticator configuration'
  )

  // Account for a request crossing the 30-second boundary. The server accepts
  // one adjacent period, and enrollment consumes the first of the two codes.
  const next = setup.time + 5000
  const confirmed = await call('mfaConfirm', { factor: otp.generate({ timestamp: next - 30000 }) }, session)
  const codes = confirmed.data.backupCodes
  check(
    confirmed.data.mfa && codes?.length === 8 && new Set(codes).size === 8,
    'Missing or duplicate backup codes'
  )
  await call('state', {}, old.session, 401)
  const state = await call('state', {}, session)
  check(state.data.user.mfa, 'Enrollment was not saved')
  const serialized = JSON.stringify(state.data)
  check(
    ![setup.data.secret, ...codes].some((code) => serialized.includes(code)),
    'Setup secret or backup code exposed in state'
  )

  const challenge = await call('login', credentials, '', 428)
  const totp = { ...credentials, factor: otp.generate({ timestamp: Math.max(next, challenge.time) }) }
  const authorized = await call('login', totp)
  check(authorized.data.user.mfa, 'TOTP login lost MFA state')
  await call('login', totp, '', 400)
  const backup = { ...credentials, factor: codes[0] }
  const alternate = await call('login', backup)
  check(alternate.data.user.mfa, 'Backup login unexpectedly disabled MFA')
  await call('login', backup, '', 400)

  const reset = { username, recoveryCode, password: newPassword }
  await call('recover', reset, '', 428)
  const restored = await call('recover', { ...reset, factor: codes[1] })
  check(
    restored.data.user.mfa && restored.data.recoveryCode && restored.data.recoveryCode !== recoveryCode,
    'Recovery did not rotate recovery code or preserve MFA'
  )
  await call('state', {}, authorized.session, 401)
  await call('state', {}, alternate.session, 401)
  const refresh = await call(
    'mfaRefresh',
    { currentPassword: newPassword, factor: codes[2] },
    restored.session
  )
  const replacement = refresh.data.backupCodes
  check(
    replacement?.length === 8 && replacement.every((code) => !codes.includes(code)),
    'Backup codes failed to rotate'
  )
  await call('mfaDisable', { currentPassword: newPassword, factor: codes[3] }, restored.session, 400)
  const disabled = await call(
    'mfaDisable',
    { currentPassword: newPassword, factor: replacement[0] },
    restored.session
  )
  check(disabled.data.mfa === false, 'MFA disable was not confirmed')
  const final = await call('login', { username, password: newPassword })
  check(final.data.user.mfa === false, 'MFA disable did not persist')
  console.log(
    'MFA enrollment, session revocation, TOTP and backup-code replay protection, recovery, rotation and disable passed.'
  )
}

try {
  await test()
} catch (error) {
  // Never print request or response values, exception bodies, OTPs or cookies.
  console.error(stage, error instanceof TestFailure ? error.message : 'Request or validation failed')
  process.exitCode = 1
} finally {
  await Promise.allSettled([...cookies].map((cookie) => call('logout', {}, cookie)))
}
