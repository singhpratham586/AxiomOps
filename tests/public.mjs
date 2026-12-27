// Only target an AxiomOps public demo with isolated visitor data. This test
// executes a simulated approval for INC-1042 in a fresh browser context.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

assert.ok(process.env.BASE_URL, 'Set BASE_URL to the public demo origin')
const base = new URL(process.env.BASE_URL)
assert.ok(
  (base.protocol === 'https:' ||
    (base.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(base.hostname))) &&
    !base.username &&
    !base.password &&
    base.pathname === '/' &&
    !base.search &&
    !base.hash,
  'Supply a public HTTPS origin without credentials, a path or query parameters'
)
const screens = process.env.SCREENSHOT_DIR
if (screens) await mkdir(screens, { recursive: true })
const errors = []
const incident = '/app/incidents/INC-1042?tenant=retail'
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined })
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const link = (scope, name) => scope.getByRole('link', { name, exact: true })
const screenshot = async (page, name) => {
  if (!screens) return
  await page.screenshot({ path: join(screens, name + '.png'), animations: 'disabled' })
}

async function visitor(label) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(25000)
  page.setDefaultNavigationTimeout(45000)
  page.on('pageerror', (error) => {
    console.error(label, error.message)
    errors.push(error.message)
  })
  page.on('console', (message) => {
    console.log(label, message.type(), message.text().slice(0, 300))
    if (message.type() === 'error') errors.push(message.text().slice(0, 300))
  })
  page.on('response', (response) => {
    const request = response.request()
    const url = new URL(response.url())
    const status = response.status()
    const line = [label, request.method(), url.pathname, status].join(' ')
    if (status >= 400 || ['document', 'fetch', 'xhr'].includes(request.resourceType())) console.log(line)
    if (status >= 400) errors.push(line)
  })
  page.on('requestfailed', (request) => {
    const message = request.failure()?.errorText
    // Navigating between pages intentionally cancels in-flight telemetry polls.
    if (message === 'net::ERR_ABORTED' && ['fetch', 'xhr'].includes(request.resourceType())) return
    const line = [label, request.method(), new URL(request.url()).pathname, message].join(' ')
    errors.push(line)
    console.error(line)
  })
  return page
}

async function open(page, path) {
  const response = await page.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded' })
  assert.equal(response?.status(), 200, 'Public route failed: ' + path)
  assert.equal(new URL(page.url()).pathname, new URL(path, base).pathname, 'Unexpected redirect')
}

async function verifyLanding(page) {
  await open(page, '/')
  await page.locator('.particle-core canvas').waitFor()
  await page.locator('.node-state.Connected').nth(5).waitFor()
  assert.equal(await page.locator('.system-node').count(), 6)
  const lowPower = (await page.locator('html').getAttribute('data-power')) === 'low'
  if (!lowPower) {
    const tracer = page.locator('.orbit-lines .tracer').first()
    const start = await tracer.evaluate((el) => getComputedStyle(el).offsetDistance)
    await page.waitForFunction(
      (initial) =>
        getComputedStyle(document.querySelector('.orbit-lines .tracer')).offsetDistance !== initial,
      start
    )
  }
  await button(page, 'Pause animations').click()
  await page.locator('html[data-motion="reduced"]').waitFor()
  await button(page, 'Play animations').click()
  await page.locator('html[data-motion="full"]').waitFor()
  await page.mouse.move(0, 0)
  await screenshot(page, 'landing')
  await button(page, 'Inspect SAP ERP connection').click()
  const details = page.getByRole('region', { name: 'SAP ERP connection' })
  await details.getByText('Simulated connector', { exact: true }).waitFor()
  assert.match(await details.innerText(), /Connected\s*\d+ records/)
  await page.keyboard.press('Escape')
  await details.waitFor({ state: 'hidden' })
  console.log('Landing, ' + (lowPower ? 'low-power mode' : 'moving data stream') + ', pause and SAP passed')
}

async function investigate(page) {
  await link(page, 'Use cases').click()
  const preview = page.locator('.case-detail')
  await preview.getByText('INC-1042', { exact: true }).waitFor()
  await preview.getByText('Open', { exact: true }).waitFor()
  await button(preview, 'Start investigation').click()
  await preview.getByRole('progressbar').waitFor()
  const review = link(preview, 'Review proposal')
  await review.waitFor({ timeout: 60000 })
  assert.equal(await preview.locator('.case-progress li').count(), 5)
  assert.match(await preview.locator('.proposal').innerText(), /Inventory mismatch/)
  await review.click()
  await page.waitForURL((url) => url.pathname === '/app/incidents/INC-1042')
  await button(page, 'Approve & execute').waitFor()
  assert.equal(await page.locator('.ax-evidence').count(), 5)
  assert.match(await page.locator('.ax-proposal h3').innerText(), /West warehouse/)
  await page.locator('.pipe-current').getByText('Approve', { exact: true }).waitFor()
  await button(page, 'Correlate · done').click()
  await page
    .locator('.pipe-readout')
    .getByText(/Inventory mismatch/)
    .waitFor()
  await button(page, 'Follow live').click()
  await screenshot(page, 'proposal')
  console.log('Preview, five evidence records and proposal handoff passed')
}

async function approve(page) {
  await button(page, 'Approve & execute').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText(/INC-1042.*West warehouse/).waitFor()
  await button(dialog, 'Approve & execute').click()
  const verified = page.getByRole('heading', { name: 'Verified resolution', exact: true })
  await verified.waitFor()
  const response = await page.reload({ waitUntil: 'domcontentloaded' })
  assert.equal(response?.status(), 200)
  await verified.waitFor()
  await page
    .locator('.ax-status')
    .getByText('Resolved', { exact: true })
    .or(page.locator('.ax-status').filter({ hasText: /^Resolved$/ }))
    .first()
    .waitFor()
  assert.equal(await page.locator('.pipe-done').count(), 6)
  await screenshot(page, 'resolved')
  await link(page, 'Audit').click()
  await page
    .locator('.ax-audit strong')
    .filter({ hasText: /^Outcome verified$/ })
    .waitFor()
  assert.equal(await page.getByLabel('Search audit trail').inputValue(), 'INC-1042')
  for (const name of ['Action approved', 'Action executed', 'Outcome verified']) {
    const row = page.locator('.ax-audit').filter({ has: page.getByText(name, { exact: true }) })
    assert.equal(await row.count(), 1, 'Expected one audit event for ' + name)
    const text = await row.innerText()
    assert.match(text, /INC-1042-/)
    if (name === 'Outcome verified') assert.match(text, /ORD-8842.*warehouse = West/)
  }
  await screenshot(page, 'audit')
  console.log('Approval, reload persistence and audited order reassignment passed')
}

let current
try {
  current = await visitor('first')
  await verifyLanding(current)
  await investigate(current)
  await approve(current)
  current = await visitor('second')
  await open(current, '/app/dashboard')
  await current.getByRole('heading', { name: 'Operations overview', exact: true }).waitFor()
  await screenshot(current, 'dashboard')
  await open(current, incident)
  await button(current, 'Start investigation').waitFor()
  await current
    .locator('.ax-status')
    .filter({ hasText: /^Open$/ })
    .waitFor()
  assert.equal(await current.locator('.ax-evidence').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Second visitor sees a fresh incident. Public smoke test passed at ' + base.origin)
} catch (error) {
  if (current) await screenshot(current, 'failure').catch(() => {})
  throw error
} finally {
  await browser.close()
}
