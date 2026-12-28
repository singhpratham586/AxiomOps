import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowLeft, ShieldCheck, Copy, Check, KeyRound } from 'lucide-react'
import Brand from '../Brand.jsx'
import ParticleCore from '../scene/ParticleCore.jsx'
import Google, { Factor } from './Google.jsx'
import './entry.css'
const Security = lazy(() => import('./Security.jsx'))
const Console = lazy(() => import('./Console.jsx'))

async function call(action, params = {}) {
  const r = await fetch('/api/ops', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify({ ...params, action }),
  })
  const body = await r.json().catch(() => null)
  if (!r.ok || !body)
    throw Object.assign(new Error(body?.error || 'The workspace service is unavailable.'), {
      status: r.status,
    })
  return body
}
const title = {
  login: 'Sign in',
  register: 'Create account',
  recover: 'Reset password',
  security: 'Account security',
  changePassword: 'Change password',
  google: 'Google sign-in',
  backup: 'Save your recovery code',
  loading: 'Opening workspace…',
  failed: 'Connection interrupted',
}
function Scene() {
  const stage = useRef(null),
    aim = useRef({ rx: 0, ry: 0, x: 0, y: 0 })
  return (
    <aside className="entry-scene" ref={stage} aria-hidden="true">
      <ParticleCore stage={stage} aim={aim} />
      <div className="entry-caption">
        Connect.
        <br />
        Investigate.
        <br />
        Resolve<span>.</span>
      </div>
    </aside>
  )
}
export default function Entry() {
  const [mode, setMode] = useState('loading'),
    [initial, setInitial] = useState(null)
  const [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [code, save] = useState(''),
    [copied, copy] = useState(false)
  const [challenge, askFactor] = useState(false)
  const [sso, setSso] = useState(null)
  const [google, setGoogle] = useState(null)
  useEffect(() => {
    call('googleConfig')
      .then(setSso)
      .catch(() => {})
  }, [])
  async function beginGoogle(link, currentPassword, factor) {
    const config = await call('googleStart', { link, currentPassword, factor })
    setGoogle({ ...config, link })
    change('google')
  }
  function change(next) {
    askFactor(false)
    if (next !== 'console') document.title = title[next] + ' · AxiomOps'
    fail('')
    setMode(next)
    save('')
    copy(false)
  }
  const api = useCallback(async (action, params) => {
    try {
      return await call(action, params)
    } catch (err) {
      if (err.status === 401) {
        setInitial(null)
        change('login')
        fail('Your session has expired. Please sign in again.')
      }
      throw err
    }
  }, [])
  const load = useCallback(async () => {
    change('loading')
    const workspaceId = new URLSearchParams(location.search).get('workspace')
    try {
      let data
      try {
        data = await call('state', { workspaceId })
      } catch (e) {
        if (e.status !== 403) throw e
        history.replaceState(null, '', '/app/dashboard')
        data = await call('state')
      }
      setInitial(data)
      const url = new URL(location.href)
      url.searchParams.delete('tenant')
      url.searchParams.set('workspace', data.workspace.id)
      history.replaceState(null, '', url)
      change('console')
    } catch (e) {
      if (e.status === 401) {
        setInitial(null)
        change('login')
      } else {
        change('failed')
        fail(e.message)
      }
    }
  }, [])
  useEffect(() => {
    load()
    const resume = (e) => {
      if (e.persisted) load()
    }
    const sync = (e) => {
      if (e.key === 'axiom.session') location.reload()
    }
    window.addEventListener('pageshow', resume)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('storage', sync)
    }
  }, [load])
  const announce = () => {
    try {
      localStorage.setItem('axiom.session', String(Date.now()))
    } catch {}
  }
  async function signOut() {
    try {
      await call('logout')
      announce()
      setInitial(null)
      history.replaceState(null, '', '/app/dashboard')
      change('login')
    } catch (e) {
      change('failed')
      fail('Sign out failed. Reconnect and try again.')
    }
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    wait(true)
    fail('')
    try {
      const params = Object.fromEntries(new FormData(e.currentTarget))
      if (params.confirm !== undefined && params.password !== params.confirm)
        throw Error('Passwords do not match.')
      delete params.confirm
      const { recoveryCode } = await call(mode, params)
      announce()
      if (recoveryCode) {
        change('backup')
        save(recoveryCode)
      } else await load()
    } catch (e) {
      if (e.status === 428) askFactor(true)
      if (form.elements.factor) {
        form.elements.factor.value = ''
        form.elements.factor.focus()
      }
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  if (mode === 'security' && initial)
    return (
      <Suspense
        fallback={
          <div role="status" className="entry-wait">
            Opening security…
          </div>
        }
      >
        <Security
          user={initial.user}
          call={api}
          changePassword={() => change('changePassword')}
          close={load}
          signOut={signOut}
          workspaceOnly={sso?.workspaceOnly}
          linkGoogle={sso?.configured ? (password, factor) => beginGoogle(true, password, factor) : undefined}
        />
      </Suspense>
    )
  if (mode === 'console' && initial)
    return (
      <Suspense
        fallback={
          <div className="entry-wait" role="status">
            Opening workspace…
          </div>
        }
      >
        <Console
          user={initial.user}
          api={api}
          initial={initial}
          signOut={signOut}
          account={() => change('security')}
        />
      </Suspense>
    )
  const login = mode === 'login',
    register = mode === 'register',
    reset = mode === 'recover',
    settings = mode === 'changePassword'
  if (mode === 'loading')
    return (
      <div className="entry-wait" role="status">
        <Brand />
        {title.loading}
      </div>
    )
  return (
    <main className="entry">
      <section>
        <a className="entry-brand" href="/" aria-label="AxiomOps home">
          <Brand />
        </a>
        <div className="entry-box">
          <div className="entry-eyebrow">
            <ShieldCheck size={16} /> Operations workspace
          </div>
          <h1>{title[mode]}</h1>
          {error && (
            <p className="entry-error" role="alert">
              {error}
            </p>
          )}
          {mode === 'google' ? (
            <Google config={google} call={call} announce={announce} />
          ) : mode === 'failed' ? (
            <button className="entry-go" onClick={load}>
              Try again
            </button>
          ) : mode === 'backup' ? (
            <>
              <p>
                Keep this code in a password manager. You’ll need it to reset your password. It works once and
                replaces any previous code.
              </p>
              <div className="entry-code">
                <code>{code}</code>
                <button
                  aria-label="Copy recovery code"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(code)
                      copy(true)
                    } catch {
                      fail('Select the code to copy it manually.')
                    }
                  }}
                >
                  {copied ? <Check /> : <Copy />}
                </button>
              </div>
              <button className="entry-go" onClick={load}>
                I’ve saved my code <ArrowRight size={18} />
              </button>
            </>
          ) : (
            <>
              <p>
                {login
                  ? 'Use your AxiomOps account to continue.'
                  : register
                    ? 'Create a private workspace and invite your team by username.'
                    : reset
                      ? 'Use the recovery code you saved when setting up your account.'
                      : 'Changing your password ends all other sessions and gives you a new recovery code.'}
              </p>
              <form key={mode} onSubmit={submit}>
                {register && (
                  <label>
                    Display name
                    <input name="name" autoComplete="name" maxLength={50} required />
                  </label>
                )}
                {!settings && (
                  <label>
                    Username
                    <input
                      name="username"
                      autoComplete="username"
                      minLength={3}
                      maxLength={32}
                      pattern="[a-zA-Z0-9_\-]{3,32}"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                    />
                    {register && <small>3–32 letters, numbers, hyphens or underscores</small>}
                  </label>
                )}
                {reset && (
                  <label>
                    Recovery code
                    <input name="recoveryCode" type="password" autoComplete="off" required />
                  </label>
                )}
                {settings && (
                  <label>
                    Current password
                    <input name="currentPassword" type="password" autoComplete="current-password" required />
                  </label>
                )}
                <label>
                  {reset || settings ? 'New password' : 'Password'}
                  <input
                    name="password"
                    type="password"
                    autoComplete={login ? 'current-password' : 'new-password'}
                    placeholder={login ? '' : 'At least 12 characters'}
                    required
                    minLength={12}
                    maxLength={128}
                  />
                </label>
                {!login && (
                  <label>
                    Confirm password
                    <input
                      name="confirm"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={12}
                      maxLength={128}
                    />
                  </label>
                )}
                {challenge && <Factor />}
                {login && (
                  <button className="entry-text" type="button" onClick={() => change('recover')}>
                    <KeyRound size={14} /> Forgot password?
                  </button>
                )}
                <button className="entry-go" disabled={busy}>
                  {busy ? 'Please wait…' : settings ? 'Change password' : title[mode]}
                  <ArrowRight size={18} />
                </button>
              </form>
              {(login || register) && sso?.configured && (
                <>
                  <button
                    className="entry-sso"
                    disabled={busy}
                    onClick={async () => {
                      wait(true)
                      fail('')
                      try {
                        await beginGoogle(false)
                      } catch (e) {
                        fail(e.message)
                      } finally {
                        wait(false)
                      }
                    }}
                  >
                    Continue with {sso.workspaceOnly ? 'Google Workspace' : 'Google'}
                  </button>
                  {!sso.workspaceOnly && (
                    <small className="entry-google-note">Personal Gmail and Google Workspace</small>
                  )}
                </>
              )}
              <div className="entry-other">
                {login ? 'New to AxiomOps? ' : register ? 'Already registered? ' : ''}
                <button
                  disabled={busy}
                  onClick={() => change(login ? 'register' : settings ? 'security' : 'login')}
                >
                  {login ? 'Create account' : settings ? 'Back to security' : 'Sign in'}
                </button>
              </div>
            </>
          )}
        </div>
        <a className="entry-back" href="/">
          <ArrowLeft size={15} /> Back to website
        </a>
      </section>
      <Scene />
    </main>
  )
}
