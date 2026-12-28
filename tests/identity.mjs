// Opt in with BASE_URL on an AxiomOps instance you control. This creates one QA account.
// Budget per run: 10 identity requests (1 registration, 7 login, 2 recovery), 6 factor attempts.
import { randomBytes } from 'node:crypto'
import { TOTP } from 'otpauth'
import { chromium } from 'playwright'

let stage = 'configuration'
let browser
class TestFailure extends Error {}
function check(condition, message) {
  if (!condition) throw new TestFailure(message)
}

async function run() {
  const { BASE_URL, BROWSER_PATH } = process.env
  check(URL.canParse(BASE_URL), 'Set BASE_URL to an AxiomOps origin.')
  const url = new URL(BASE_URL)
  check(
    (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) &&
      url.pathname === '/' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash,
    'Use an HTTPS or loopback HTTP origin without credentials or a path.'
  )
  stage = 'launch'
  browser = await chromium.launch({ executablePath: BROWSER_PATH || undefined })
  const page = await browser.newPage({ viewport: { width: 1420, height: 920 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(30_000)
  const username = 'qa_' + randomBytes(10).toString('hex')
  const password = randomBytes(24).toString('hex')
  let pageErrors = 0
  page.on('pageerror', () => {
    pageErrors++
  })
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const field = (name) => page.locator('form input[name="' + name + '"]')
  const dialog = page.getByRole('dialog', { name: 'Account', exact: true })
  async function accountAction(name) {
    await page.locator('.ax-profile').click()
    await button(name, dialog).click()
  }
  async function signOut() {
    await accountAction('Sign out')
    await button('Sign in').waitFor()
  }
  // Submit via the UI. Only check HTTP status and server time, never log response bodies.
  async function submit(action, label, status) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url() === url.origin + '/api/ops' &&
          r.request().method() === 'POST' &&
          r.request().postDataJSON()?.action === action
      ),
      button(label).click(),
    ])
    check(response.status() === status, 'Unexpected authentication status')
    return Date.parse(response.headers().date) || Date.now()
  }
  async function challenge(value, recoveryCode) {
    await field('username').fill(username)
    await field('password').fill(value)
    if (recoveryCode) {
      await field('recoveryCode').fill(recoveryCode)
      await field('confirm').fill(value)
      await submit('recover', 'Reset password', 428)
    } else await submit('login', 'Sign in', 428)
    await field('factor').waitFor()
    check(!(await page.locator('.ax-profile, .entry-code').count()), 'MFA challenge was bypassed')
  }
  async function signInWith(factor) {
    await field('factor').fill(factor)
    await submit('login', 'Sign in', 200)
    await page.locator('.ax-profile').waitFor()
  }

  stage = 'registration'
  console.log('Disposable account', username)
  await page.goto(url.origin + '/app/dashboard')
  check(new URL(page.url()).origin === url.origin, 'Unexpected redirect')
  await button('Create account').click()
  await field('name').fill('QA Identity')
  await field('username').fill(username)
  await field('password').fill(password)
  await field('confirm').fill(password)
  await submit('register', 'Create account', 200)
  const recoveryCode = (await page.locator('.entry-code code').innerText()).trim()
  check(recoveryCode.length > 0, 'Missing account recovery code')
  await button('I’ve saved my code').click()

  stage = 'authenticator setup'
  await accountAction('Account security')
  await button('Set up MFA').click()
  await field('currentPassword').fill(password)
  const serverTime = await submit('mfaBegin', 'Continue', 200)
  const details = page.locator('.sec-scan details')
  await details.waitFor()
  if (!(await details.evaluate((el) => el.open))) await details.locator('summary').click()
  const secret = (await details.locator('code').innerText()).trim()
  check(/^[A-Z2-7]{32}$/.test(secret), 'Missing manual setup key')
  const authenticator = new TOTP({ secret, digits: 6, algorithm: 'SHA1', period: 30 })
  await field('factor').fill(authenticator.generate({ timestamp: serverTime }))
  await submit('mfaConfirm', 'Enable MFA', 200)

  stage = 'backup code issuance'
  await button('I’ve saved my codes').waitFor()
  const codes = await page.locator('.sec-codes code').allTextContents()
  check(
    codes.length === 8 &&
      new Set(codes).size === 8 &&
      codes.every((code) => /^[A-F0-9]{4}(?:-[A-F0-9]{4}){3}$/.test(code)),
    'Expected eight distinct backup codes'
  )
  await button('I’ve saved my codes').click()
  stage = 'first sign-out'
  await signOut()

  stage = 'password challenge'
  await challenge(password)
  stage = 'backup code sign-in'
  await signInWith(codes[0])
  await signOut()

  stage = 'backup code replay rejection'
  await challenge(password)
  await field('factor').fill(codes[0])
  const rejectedAt = await submit('login', 'Sign in', 400)
  await page.getByRole('alert').filter({ hasText: 'Invalid or already used code' }).waitFor()
  check((await field('factor').inputValue()) === '', 'Rejected factor was not cleared')
  check(!(await page.locator('.ax-profile').count()), 'Reused backup code opened workspace')

  stage = 'authenticator sign-in'
  // Enrollment consumed its counter. Use the next tick if still within that same period.
  const nextTick = (Math.floor(serverTime / 30_000) + 1) * 30_000
  await signInWith(authenticator.generate({ timestamp: Math.max(nextTick, rejectedAt) }))
  await signOut()

  stage = 'password recovery challenge'
  const newPassword = randomBytes(24).toString('hex')
  await button('Forgot password?').click()
  await challenge(newPassword, recoveryCode)
  stage = 'password recovery with MFA'
  await field('factor').fill(codes[1])
  await submit('recover', 'Reset password', 200)
  const replacement = (await page.locator('.entry-code code').innerText()).trim()
  check(replacement && replacement !== recoveryCode, 'Account recovery code did not rotate')
  await button('I’ve saved my code').click()
  await signOut()

  stage = 'new password and MFA persistence'
  await challenge(newPassword)
  await signInWith(codes[2])
  await accountAction('Account security')
  await button('Disable MFA').waitFor()
  await button('Replace backup codes').waitFor()
  await button('Back to workspace').click()
  stage = 'final sign-out'
  await signOut()
  await page.reload()
  await button('Sign in').waitFor()
  check(pageErrors === 0, 'Unexpected page errors')
  console.log(
    'Registration, MFA enrollment, backup sign-in, replay rejection, TOTP, protected recovery, new password sign-in and sign-out passed.'
  )
}

try {
  await run()
} catch (error) {
  // Playwright exceptions can contain form values. Only emit controlled diagnostics.
  console.error(stage, error instanceof TestFailure ? error.message : 'Browser interaction failed')
  process.exitCode = 1
} finally {
  if (browser)
    await browser.close().catch(() => {
      process.exitCode = 1
    })
}
