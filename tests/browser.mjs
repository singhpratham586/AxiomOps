// Test against the compiled assets and a disposable SQLite database.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const host = '127.0.0.1'
const listener = createServer().listen(0, host)
await once(listener, 'listening')
const { port } = listener.address()
listener.close()
await once(listener, 'close')
const origin = 'http://' + host + ':' + port
const child = spawn(process.execPath, ['serve.mjs'], {
  cwd: fileURLToPath(new URL('../', import.meta.url)),
  env: { ...process.env, HOST: host, PORT: String(port), AXIOM_DB: ':memory:' },
  stdio: ['ignore', 'pipe', 'inherit'],
  windowsHide: true,
})
const errors = []
let browser
try {
  await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', (n) => reject(new Error('Unexpected server exit ' + n)))
    child.stdout.on('data', (buf) => {
      if (buf.toString().includes(origin)) resolve()
    })
  })
  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined })
  const visit = async (options = {}, script) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...options })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    if (script) await page.addInitScript(script)
    await page.goto(origin)
    await page.waitForSelector('.node-state.Connected')
    await page.waitForSelector('.particle-core canvas')
    return page
  }
  const page = await visit()
  const button = (name) => page.getByRole('button', { name, exact: true })
  const root = page.locator('html')
  await page.waitForFunction(() => document.querySelector('.network-stage').style.opacity === '1')
  assert.equal(await page.locator('.system-node').count(), 6)
  const drag = page.locator('.rotator')
  await drag.hover()
  const hasMouse = await page.evaluate(() => matchMedia('(pointer:fine) and (hover:hover)').matches)
  if (hasMouse) await page.waitForSelector('.ax-pointer[data-mode=drag] .ax-ring')
  await page.mouse.down()
  await page.mouse.move(922, 370, { steps: 9 })
  await page.mouse.up()
  await drag.focus()
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-ax-pointer'))
  const sap = button('Inspect SAP ERP connection')
  await sap.hover()
  if (hasMouse) await page.waitForSelector('.ax-pointer[data-mode=node] .ax-ring')
  await sap.click()
  await page.getByText('Simulated connector').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await sap.getAttribute('aria-expanded'), 'false')
  if (hasMouse) {
    await button('Motion and cursor settings').click()
    const toggle = page.getByRole('switch', { name: 'Custom cursor' })
    await toggle.click()
    assert.equal(await root.getAttribute('data-cursor-enabled'), 'false')
    await toggle.click()
    assert.equal(await root.getAttribute('data-cursor-enabled'), 'true')
    await page.keyboard.press('Escape')
  }
  await button('Pause animations').click()
  await page.reload()
  await button('Play animations').waitFor()
  assert.equal(await root.getAttribute('data-motion'), 'reduced')
  assert.equal(await page.locator('.ax-pointer').count(), 0)
  await page.route('**/test-axe.js', (route) =>
    route.fulfill({
      path: fileURLToPath(new URL('../node_modules/axe-core/axe.min.js', import.meta.url)),
      contentType: 'application/javascript',
    })
  )
  await page.addScriptTag({ url: origin + '/test-axe.js' })
  const violations = await page.evaluate(async () => {
    const results = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return results.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((node) => [node.target, node.failureSummary]),
    }))
  })
  if (violations.length) console.log('Accessibility issues', JSON.stringify(violations))
  await button('Play animations').click()
  await page.getByRole('link', { name: 'How it works', exact: true }).click()
  await page.getByRole('button', { name: /Investigate the evidence/ }).click()
  assert.equal(await page.locator('.plate-1.illuminated').count(), 1)
  await page.locator('#integrations button').first().click()
  await page.locator('#system-inventory').waitFor()
  console.log('Network, display settings, keyboard rotation, architecture and integration controls passed.')
  await button('Supplier delay').click()
  await page.getByText('Inbound parts missed delivery', { exact: true }).waitFor()
  await button('Duplicate payment').click()
  await page.getByText('Duplicate payment record', { exact: true }).waitFor()
  await button('Delayed shipment').click()
  await button('Start investigation').click()
  await page.getByRole('progressbar').waitFor()
  const link = page.getByRole('link', { name: 'Review proposal' })
  await link.waitFor({ timeout: 17000 })
  assert.equal(await page.locator('.case-progress li').count(), 5)
  await link.click()
  await button('Approve & execute').waitFor()
  assert.match(page.url(), /incidents\/INC-1042/)
  assert.equal(await page.locator('.ax-pointer').count(), 0)
  await page.close()
  console.log('Live preview and pending proposal handoff passed.')
  const phone = await visit({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  assert.equal(await phone.locator('.ax-pointer').count(), 0)
  assert.equal(await phone.locator('html').getAttribute('data-motion'), 'reduced')
  await phone.getByRole('button', { name: 'Open menu' }).tap()
  await phone.getByRole('link', { name: 'Use cases' }).tap()
  assert.equal(await phone.locator('.mobile-open').count(), 0)
  for (const width of [320, 355, 390, 540, 745, 820, 910, 1050, 1330, 1920]) {
    await phone.setViewportSize({ width, height: 840 })
    const issues = await phone.evaluate(() => {
      const shown = [
        ...document.querySelectorAll(
          '.system-node,.action,.case-picker button,.landing h1>span>span,.top-nav a,.telemetry .metric'
        ),
      ]
      return shown
        .filter((el) => {
          const rect = el.getBoundingClientRect()
          return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1)
        })
        .map((el) => el.outerHTML.slice(0, 80))
    })
    assert.equal(issues.length, 0, JSON.stringify({ width, issues }))
  }
  await phone.close()
  const cpu = await visit({}, () => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 2 }))
  assert.equal(await cpu.locator('html').getAttribute('data-power'), 'low')
  assert.ok(await cpu.locator('.particle-core canvas').evaluate((canvas) => !!canvas.getContext('2d')))
  await cpu.close()
  const fallback = await visit({}, () => {
    const context = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : context.call(this, type, ...args)
    }
  })
  assert.ok(await fallback.locator('.particle-core canvas').evaluate((canvas) => !!canvas.getContext('2d')))
  await fallback.close()
  assert.deepEqual(errors, [])
  assert.equal(violations.length, 0)
  console.log(
    'Mobile layouts, touch, reduced motion, low-power mode, WebGL fallback and landing axe checks passed.'
  )
} finally {
  child.kill()
  await browser?.close()
}
