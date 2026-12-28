// Opt in with BASE_URL on an AxiomOps instance you control. This creates one QA account.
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

  stage = 'registration'
  console.log('Disposable account', username)
  await page.goto(url.origin + '/app/dashboard')
  check(new URL(page.url()).origin === url.origin, 'Unexpected redirect')
  await button('Create account').click()
  await field('name').fill('QA Identity')
  await field('username').fill(username)
  await field('password').fill(password)
  await field('confirm').fill(password)
  await button('Create account').click()
  await button('I’ve saved my code').click()

  stage = 'authenticator setup'
  await accountAction('Account security')
  await button('Set up MFA').click()
  await field('currentPassword').fill(password)
  // Read only the server clock from the setup response. Obtain the key through the UI.
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === url.origin + '/api/ops' &&
        r.request().method() === 'POST' &&
        r.request().postDataJSON()?.action === 'mfaBegin'
    ),
    button('Continue').click(),
  ])
  check(response.ok(), 'Could not start enrollment')
  const serverTime = Date.parse(response.headers().date) || Date.now()
  const details = page.locator('.sec-scan details')
  await details.waitFor()
  if (!(await details.evaluate((el) => el.open))) await details.locator('summary').click()
  const secret = (await details.locator('code').innerText()).trim()
  check(/^[A-Z2-7]{32}$/.test(secret), 'Missing manual setup key')
  const authenticator = new TOTP({ secret, digits: 6, algorithm: 'SHA1', period: 30 })
  await field('factor').fill(authenticator.generate({ timestamp: serverTime }))
  await button('Enable MFA').click()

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
  await field('username').fill(username)
  await field('password').fill(password)
  await button('Sign in').click()
  await field('factor').waitFor()
  check(!(await page.locator('.ax-profile').count()), 'Workspace opened before MFA')
  stage = 'backup code sign-in'
  await field('factor').fill(codes[0])
  await button('Sign in').click()
  await accountAction('Account security')
  stage = 'enrollment persistence'
  await button('Disable MFA').waitFor()
  await button('Replace backup codes').waitFor()
  await button('Back to workspace').click()
  stage = 'final sign-out'
  await signOut()
  await page.reload()
  await button('Sign in').waitFor()
  check(pageErrors === 0, 'Unexpected page errors')
  console.log(
    'Registration, authenticator enrollment, backup code sign-in, MFA persistence and sign-out passed.'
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
