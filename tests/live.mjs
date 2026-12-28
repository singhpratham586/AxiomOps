// Run only against an installation you control. Creates one account and incident.
import { chromium } from 'playwright'
import { randomBytes } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const { BASE_URL, BROWSER_PATH, SCREENSHOT_DIR, AXIOM_TEST_AI } = process.env
const origin = new URL(BASE_URL)
assert(origin.protocol === 'https:' || ['127.0.0.1', 'localhost'].includes(origin.hostname))
const ai = AXIOM_TEST_AI === '1'
const generate = AXIOM_TEST_AI === 'qwen'
const browser = await chromium.launch({ executablePath: BROWSER_PATH || undefined })
const page = await browser.newPage({ viewport: { width: 1420, height: 920 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(25000)
const errors = []
page.on('pageerror', (e) => errors.push(e.name))
page.on('response', async (r) => {
  if (r.url().endsWith('/api/ops') && r.status() >= 400 && r.status() !== 401) {
    const message = await r.json().catch(() => ({}))
    console.log('Request failed', r.status(), message.error)
  }
})
const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
const dialog = page.getByRole('dialog')
const input = (name) => page.locator('form [name="' + name + '"]')
const shot = async (name) => {
  if (!SCREENSHOT_DIR) return
  await mkdir(SCREENSHOT_DIR, { recursive: true })
  await page.screenshot({ path: join(SCREENSHOT_DIR, name + '.png'), animations: 'disabled' })
}
const username = 'qa_' + randomBytes(10).toString('hex')
const pass = randomBytes(24).toString('hex')
const title = 'Shipping queue stopped after the worker restarted'
console.log('Disposable account', username)
try {
  await page.goto(origin.href)
  await page
    .getByRole('link', { name: /Launch platform/i })
    .first()
    .click()
  await button('Sign in').waitFor()
  await shot('sign-in')
  await button('Create account').click()
  await input('name').fill('QA Operator')
  await input('username').fill(username)
  await input('password').fill(pass)
  await input('confirm').fill(pass)
  await button('Create account').click()
  await button('I’ve saved my code').click()
  await button('New incident').first().waitFor()
  console.log('Workspace', new URL(page.url()).searchParams.get('workspace'))
  await shot('empty')
  await button('New incident').first().click()
  await input('title').fill(title)
  await input('description').fill(
    'The worker restarted at 10:01 UTC. The queue has 46 pending jobs, zero active consumers and no new completions. No data loss has been observed.'
  )
  await button('Create incident', dialog).click()
  await button('Investigate with AI').waitFor()
  if (generate) {
    await button('Generate with Qwen').click()
    await dialog.getByRole('checkbox').check()
    await button('Generate draft', dialog).click()
    await button('Cancel generation', dialog).click()
    await button('Generate with Qwen').click()
    const block = (route) => route.abort()
    await page.route('https://huggingface.co/**', block)
    await dialog.getByRole('checkbox').check()
    await button('Generate draft', dialog).click()
    await button('Retry generation', dialog).waitFor()
    await page.unroute('https://huggingface.co/**', block)
    await dialog.getByRole('checkbox').check()
    await button('Retry generation', dialog).click()
    const next = await Promise.race([
      input('cause')
        .waitFor({ timeout: 510000 })
        .then(() => true),
      button('Retry generation', dialog)
        .waitFor({ timeout: 510000 })
        .then(() => false),
    ])
    assert(next, 'Local model could not load or complete the draft.')
    assert((await input('cause').inputValue()).length > 5)
    assert((await input('plan').inputValue()).includes('3. '))
    assert(await button('Submit for approval', dialog).isDisabled())
    await dialog.getByRole('checkbox').check()
    await button('Submit for approval', dialog).click()
    await page
      .locator('.ax-proposal-body')
      .getByText(/Qwen2.5/)
      .waitFor()
  } else if (ai) {
    await button('Investigate with AI').click()
    await dialog.getByRole('checkbox').check()
    await button('Start investigation', dialog).click()
  } else {
    await button('Propose manually').click()
    await input('cause').fill('The restarted worker may have lost the queue subscription.')
    await input('plan').fill(
      'Check consumer registration, restore the subscription and verify that jobs complete.'
    )
    await button('Submit proposal', dialog).click()
  }
  await button('Approve').waitFor({ timeout: 65000 })
  if (ai) {
    await page.getByText(/Matched guide · Queue backlog/).waitFor()
    assert.equal(
      await page
        .locator('.ax-proposal-body')
        .getByText(/GTE-small/)
        .count(),
      1
    )
  }
  assert.equal(await page.locator('.pipe-readout strong').evaluate((el) => el.getClientRects().length), 1)
  await shot('proposal-live')
  await button('Approve').click()
  await button('Confirm approval', dialog).click()
  await button('Verify resolution').click()
  await input('resolution').fill('Verified the test queue drained and active consumers recovered.')
  await dialog.getByRole('checkbox').check()
  await button('Mark resolved', dialog).click()
  await page.locator('.pipe-done').nth(5).waitFor()
  await page.reload()
  await page.locator('.pipe-done').nth(5).waitFor()
  await shot('verified-live')
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await shot('mobile-live')
  await page.setViewportSize({ width: 1420, height: 920 })
  await page.locator('.ax-profile').click()
  await button('Sign out', dialog).click()
  await button('Sign in').waitFor()
  await input('username').fill(username)
  await input('password').fill(pass)
  await button('Sign in').click()
  await page.locator('.ax-profile').waitFor()
  await page
    .getByRole('link', { name: /Incidents/ })
    .first()
    .click()
  await page.getByText(title, { exact: true }).first().waitFor()
  await page.locator('.ax-profile').click()
  await button('Sign out', dialog).click()
  await button('Sign in').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Landing, registration, ' +
      (generate ? 'Qwen generation, cancellation, retry and review' : ai ? 'AI' : 'manual') +
      ' proposal, approval, verification, mobile and fresh login passed.'
  )
} catch (error) {
  console.error('Failure on', new URL(page.url()).pathname, errors)
  if (!(await page.locator('.entry-code').count())) await shot('failure-live')
  throw error
} finally {
  await browser.close()
}
