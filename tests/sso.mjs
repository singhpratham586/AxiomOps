// Exercise the production configuration without accessing a personal Google account.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const { BASE_URL, BROWSER_PATH } = process.env
const origin = new URL(BASE_URL).origin
assert(origin.startsWith('https://') || /^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/.test(origin))
const browser = await chromium.launch({ executablePath: BROWSER_PATH || undefined })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(25000)
  const issues = []
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /GSI_LOGGER|Content Security Policy/i.test(msg.text()))
      issues.push('Google sign-in failed to initialize')
  })
  await page.goto(origin + '/app/dashboard')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const begun = page.waitForResponse(
    (r) => r.url() === origin + '/api/ops' && r.request().postDataJSON()?.action === 'googleStart'
  )
  const iframe = page.waitForResponse((r) => r.url().startsWith('https://accounts.google.com/gsi/button'))
  const managedOnly = process.env.AXIOM_TEST_WORKSPACE_ONLY === '1'
  if (!managedOnly) await page.getByText('Personal Gmail and Google Workspace', { exact: true }).waitFor()
  await button(managedOnly ? 'Continue with Google Workspace' : 'Continue with Google').click()
  const start = await begun
  assert.equal(start.status(), 200)
  const data = await start.json()
  assert.equal(data.workspaceOnly, managedOnly)
  assert(data.configured && data.nonce && data.clientId)
  const gis = await iframe
  assert.equal(gis.status(), 200)
  assert.equal(new URL(gis.url()).searchParams.get('client_id'), data.clientId)
  await page.locator('iframe[src^="https://accounts.google.com/gsi/button"]').waitFor({ state: 'visible' })
  const cookies = await page.context().cookies(origin)
  assert(
    cookies.some(
      (c) =>
        c.name.endsWith('axiom_identity') &&
        c.httpOnly &&
        c.sameSite === 'Strict' &&
        (!origin.startsWith('https:') || c.secure)
    )
  )
  assert.deepEqual(issues, [])
  await button('Back to sign in').click()
  await button('Sign in').waitFor()
  console.log(
    (managedOnly ? 'Workspace-only' : 'Gmail and Workspace') +
      ' configuration, sign-in challenge, Google Identity Services button and return path passed. No Google account used.'
  )
} finally {
  await browser.close()
}
