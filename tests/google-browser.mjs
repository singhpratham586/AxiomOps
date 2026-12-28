// Browser-only integration fixture. The provider UI and issuer are test doubles.
// All sign-in, cookie, factor and workspace requests use the application HTTP handler.
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { TOTP } from 'otpauth'
import assert from 'node:assert/strict'
import { handler } from '../live/http.mjs'

export async function testGoogleBrowser(sql, issue, stage) {
  assert.equal(process.env.GOOGLE_CLIENT_ID, '111111-offline.apps.googleusercontent.com')
  assert(!process.env.DATABASE_URL)
  delete process.env.AXIOM_HTTPS
  delete process.env.VERCEL
  process.env.NODE_ENV = 'test'
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined })
  const app = createServer(handler(false, () => sql))
  try {
    app.listen(0, '127.0.0.1')
    await once(app, 'listening')
    const origin = 'http://127.0.0.1:' + app.address().port
    for (const profile of [
      { sub: 'browser-gmail', email: 'browser-test@gmail.com' },
      { sub: 'browser-managed', email: 'test@example.org', hd: 'example.org' },
    ]) {
      const step = (name) => stage((profile.hd ? 'Managed' : 'Gmail') + ' UI / ' + name)
      step('sign-in')
      const page = await browser.newPage({
        reducedMotion: 'reduce',
        viewport: { width: profile.hd ? 390 : 1366, height: 870 },
      })
      page.setDefaultTimeout(10000)
      const errors = []
      let issuedNonce
      page.on('pageerror', (e) => errors.push(e.name))
      await page.exposeFunction('issueForLocalTest', async (clientId, nonce) => {
        assert.equal(clientId, process.env.GOOGLE_CLIENT_ID)
        issuedNonce = nonce
        return issue(profile, { clientId, nonce })
      })
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (url.href === 'https://accounts.google.com/gsi/client') {
          return route.fulfill({
            contentType: 'text/javascript',
            body: `
            let options
            window.google={accounts:{id:{
              initialize(config){options=config},
              renderButton(host){
                const button=document.createElement('button')
                button.textContent='Use test identity'
                button.onclick=async()=>options.callback({credential:await window.issueForLocalTest(options.client_id,options.nonce)})
                host.appendChild(button)
              }
            }}}
          `,
          })
        }
        if (url.origin !== origin) return route.abort()
        if (url.pathname === '/api/ops') return route.continue()
        const file = /^\/assets\/[\w.-]+$/.test(url.pathname) ? url.pathname : '/index.html'
        return route.fulfill({ path: fileURLToPath(new URL('../dist' + file, import.meta.url)) })
      })
      const button = (name) => page.getByRole('button', { name, exact: true })
      const factor = page.locator('input[name=factor]')
      const loggedIn = page.locator('.ax-top')
      const openProfile = async () => {
        await loggedIn.waitFor()
        if (await button('Open navigation').isVisible()) await button('Open navigation').click()
        await page.locator('.ax-profile:visible').click()
      }
      const openSecurity = async () => {
        await openProfile()
        await button('Account security').click()
        await page.getByText('Connected as ' + profile.email, { exact: true }).waitFor()
      }
      const beginSetup = async () => {
        await button('Continue').click()
        await page.locator('.sec-scan summary').click()
        return new TOTP({ secret: (await page.locator('.sec-scan code').innerText()).trim() })
      }
      const expectStatus = async (action, status, submit) => {
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.url() === origin + '/api/ops' && r.request().postDataJSON().action === action
          ),
          submit(),
        ])
        assert.equal(response.status(), status)
      }
      const google = async () => {
        await button('Continue with Google').click()
        await button('Use test identity').click()
      }
      const signOut = async () => {
        await openProfile()
        await button('Sign out').click()
        await button('Sign in').waitFor()
      }
      const verify = async (value) => {
        await factor.fill(value)
        await button('Verify and sign in').click()
      }
      await page.goto(origin + '/app/dashboard')
      await google()
      await loggedIn.waitFor()
      const workspace = new URL(page.url()).searchParams.get('workspace')
      assert(workspace)
      step('expired enrollment')
      await openSecurity()
      await button('Set up MFA').click()
      const expired = await beginSetup()
      const setup = await sql`update ops.users set mfa_pending_until=now()-interval '1 second'
        where google_sub=${profile.sub} and mfa_pending is not null`
      assert.equal(setup.count, 1)
      await factor.fill(expired.generate())
      await expectStatus('mfaConfirm', 409, () => button('Enable MFA').click())
      await page.getByRole('alert').filter({ hasText: 'Authenticator setup expired' }).waitFor()
      assert.equal(await page.locator('.sec-scan').count(), 0)
      assert.equal(await factor.count(), 0)
      step('fresh enrollment')
      const otp = await beginSetup()
      assert(otp.secret.base32 !== expired.secret.base32)
      const time = Date.now()
      await factor.fill(otp.generate({ timestamp: time }))
      await button('Enable MFA').click()
      await button('I’ve saved my codes').waitFor()
      const backup = await page.locator('.sec-codes code').allTextContents()
      assert.equal(backup.length, 8)
      await button('I’ve saved my codes').click()
      await signOut()
      step('expired Google MFA challenge and restart')
      await google()
      await factor.waitFor()
      const removed = await sql`delete from ops.identity_requests where nonce=${issuedNonce}`
      assert.equal(removed.count, 1)
      await expectStatus('googleFinish', 401, () => verify(backup[0]))
      await button('Restart Google sign-in').waitFor()
      assert.equal(await factor.count(), 0)
      assert.equal(await loggedIn.count(), 0)
      await button('Restart Google sign-in').click()
      await button('Sign in').waitFor()
      step('MFA challenge and TOTP')
      await google()
      await factor.waitFor()
      assert.equal(await loggedIn.count(), 0)
      assert(!(await page.context().cookies(origin)).some((c) => c.name.endsWith('axiom_session')))
      const next = otp.generate({ timestamp: Math.max(time + 30000, Date.now()) })
      await verify(next)
      await loggedIn.waitFor()
      assert.equal(new URL(page.url()).searchParams.get('workspace'), workspace)
      await signOut()
      step('replayed factor and backup retry')
      await google()
      await verify(next)
      await page.getByRole('alert').filter({ hasText: 'Invalid or already used' }).waitFor()
      assert.equal(await loggedIn.count(), 0)
      await verify(backup[0])
      await loggedIn.waitFor()
      assert.equal(new URL(page.url()).searchParams.get('workspace'), workspace)
      step('disable MFA using a fresh backup code')
      await openSecurity()
      await button('Disable MFA').click()
      await factor.fill(backup[1])
      await expectStatus('mfaDisable', 200, () => button('Disable MFA').click())
      await page.getByRole('heading', { name: 'MFA disabled' }).waitFor()
      await button('Back to workspace').click()
      await signOut()
      step('sign-in after MFA removal')
      await google()
      await loggedIn.waitFor()
      assert.equal(await factor.count(), 0)
      assert.equal(new URL(page.url()).searchParams.get('workspace'), workspace)
      await openSecurity()
      await button('Set up MFA').waitFor()
      assert.equal(await button('Disable MFA').count(), 0)
      await button('Back to workspace').click()
      await signOut()
      assert.deepEqual(errors, [])
      await page.close()
    }
    console.log(
      'Isolated Gmail and Workspace browser flows passed. Enrollment, expiry recovery, TOTP, replay rejection, backup retry, MFA removal, same-workspace sign-in and logout verified.'
    )
  } finally {
    await browser.close()
    app.close()
  }
}
