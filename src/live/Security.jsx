import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Building2,
  KeyRound,
  LogOut,
  ShieldCheck,
  Smartphone,
  Ticket,
} from 'lucide-react'
import Brand from '../Brand.jsx'
import '../workspace/workspace.css'
import './security.css'

const headings = {
  home: 'Account security',
  mfaBegin: 'Set up MFA',
  mfaConfirm: 'Connect your authenticator',
  mfaRefresh: 'Replace backup codes',
  mfaDisable: 'Disable MFA',
  google: 'Link Google account',
  codes: 'Save your backup codes',
  disabled: 'MFA disabled',
}

function Setting({ icon: Icon, title, note, children }) {
  return (
    <div className="sec-row">
      <Icon size={21} aria-hidden="true" />
      <div>
        <h2>{title}</h2>
        <p>{note}</p>
      </div>
      {children}
    </div>
  )
}

function Setup({ enrollment }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let current = true
    // Keep the enrollment URI and QR image local to this screen.
    import('qrcode')
      .then(({ default: qr }) => qr.toDataURL(enrollment.uri, { width: 352, margin: 4 }))
      .then((url) => {
        if (current) setSrc(url)
      })
      .catch(() => {
        if (current) setSrc(null)
      })
    return () => {
      current = false
    }
  }, [enrollment.uri])
  return (
    <div className="sec-scan">
      {src === null ? null : src ? (
        <img src={src} alt="Scan with your authenticator app" width="176" height="176" />
      ) : (
        <span role="status">Preparing QR code…</span>
      )}
      <div>
        <h2>{src === null ? 'Enter the setup key' : 'Scan the QR code'}</h2>
        <p>
          Add AxiomOps to your authenticator app. Enter the six-digit code it shows to finish setup within 10
          minutes.
        </p>
        <details open={src === null}>
          <summary>Show manual setup key</summary>
          <code>{enrollment.secret}</code>
          <small>Choose a time-based key. Keep this key private.</small>
        </details>
      </div>
    </div>
  )
}

function Backup({ codes, username, done }) {
  const [status, setStatus] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      setStatus('Codes copied. Store them in your password manager.')
    } catch {
      setStatus('Select the codes to copy them or download the file.')
    }
  }
  function download() {
    const file = new Blob(['AxiomOps MFA backup codes for @' + username + '\n\n' + codes.join('\n') + '\n'], {
      type: 'text/plain',
    })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = 'axiomops-mfa-backup.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
    setStatus('Keep the downloaded text file somewhere private.')
  }
  return (
    <section className="ax-form">
      <strong className="sec-enabled">
        <Check size={16} /> MFA enabled
      </strong>
      <p>
        Save these single-use codes now. Previous backup codes no longer work. If you lose your authenticator,
        keep one unused code to replace this set in Account security before you sign out.
      </p>
      <div className="sec-codes">
        {codes.map((code) => (
          <code key={code}>{code}</code>
        ))}
      </div>
      <div className="ax-actions">
        <button className="ax-btn" onClick={copy}>
          <Copy size={15} />
          Copy codes
        </button>
        <button className="ax-btn" onClick={download}>
          <Download size={15} />
          Download TXT
        </button>
      </div>
      {status && <p role="status">{status}</p>}
      <button className="ax-btn ax-primary" onClick={done}>
        I’ve saved my codes
      </button>
    </section>
  )
}

export default function Security({ user, call, changePassword, close, signOut, linkGoogle, workspaceOnly }) {
  const [step, setStep] = useState('home')
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const [enrollment, setup] = useState(null)
  const [codes, save] = useState([])
  const [ssoExpired, setSsoExpired] = useState(false)
  const title = useRef(null)
  const verifying = step === 'mfaConfirm'
  const home = step === 'home'
  const linking = step === 'google'
  const password = user.hasPassword !== false
  const reauthenticate = !password && (ssoExpired || user.ssoRecent === false) && !verifying
  const needsFactor = verifying || user.mfa
  const finished = ['codes', 'disabled'].includes(step)
  useEffect(() => {
    document.title = headings[step] + ' · AxiomOps'
    title.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [step])
  function go(next) {
    report('')
    if (next !== 'mfaConfirm') setup(null)
    setStep(next)
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    const params = Object.fromEntries(new FormData(form))
    delete params.username
    if (params.factor) params.factor = params.factor.trim()
    wait(true)
    report('')
    try {
      if (linking) {
        await linkGoogle(params.currentPassword, params.factor)
        return
      }
      const result = await call(step, params)
      if (step === 'mfaBegin') {
        setup(result)
        go('mfaConfirm')
      } else if (step === 'mfaDisable') {
        go('disabled')
      } else {
        save(result.backupCodes)
        go('codes')
      }
    } catch (err) {
      if (verifying && err.status === 409) {
        go('mfaBegin')
        report('Authenticator setup expired or changed. Start again and use the new setup key.')
        return
      }
      if (!password && !verifying && err.status === 403) {
        setSsoExpired(true)
        return
      }
      report(err.message || 'Unable to update account security. Try again.')
      if (form.elements.factor) {
        form.elements.factor.value = ''
        form.elements.factor.focus()
      }
    } finally {
      wait(false)
    }
  }
  return (
    <div className="ax-workspace sec-screen">
      <header className="sec-header">
        <Brand />
        {!finished && (
          <button className="ax-link" disabled={busy} onClick={signOut}>
            <LogOut size={15} /> Sign out
          </button>
        )}
      </header>
      <main className={home ? 'sec-main' : 'sec-main sec-narrow'}>
        {!finished && (
          <button className="ax-link" disabled={busy} onClick={home ? close : () => go('home')}>
            <ArrowLeft size={15} /> {home ? 'Back to workspace' : 'Back to account security'}
          </button>
        )}
        <h1 ref={title} tabIndex={-1}>
          {headings[step]}
        </h1>
        <p className="sec-name">
          {user.name} · @{user.username}
        </p>
        <div className="ax-panel">
          {home ? (
            <section aria-label="Sign-in methods">
              <Setting
                icon={Smartphone}
                title="Multi-factor authentication"
                note={
                  user.mfa
                    ? 'Enabled. Enter an authenticator code when you sign in.'
                    : 'Require a code from your authenticator app at sign-in.'
                }
              >
                {user.mfa ? (
                  <button className="ax-btn" onClick={() => go('mfaDisable')}>
                    Disable MFA
                  </button>
                ) : (
                  <button className="ax-btn ax-primary" onClick={() => go('mfaBegin')}>
                    <ShieldCheck size={15} />
                    Set up MFA
                  </button>
                )}
              </Setting>
              {user.mfa && (
                <Setting
                  icon={Ticket}
                  title="Backup codes"
                  note="Replace codes with your authenticator or one unused backup code. If you lose your authenticator, replace the codes before you run out."
                >
                  <button className="ax-btn" onClick={() => go('mfaRefresh')}>
                    Replace backup codes
                  </button>
                </Setting>
              )}
              {password && (
                <Setting
                  icon={KeyRound}
                  title="Password"
                  note="Changing your password signs you out on other devices."
                >
                  <button className="ax-btn" onClick={changePassword}>
                    Change password
                  </button>
                </Setting>
              )}
              {(user.google || (linkGoogle && password)) && (
                <Setting
                  icon={Building2}
                  title="Google single sign-on"
                  note={
                    user.google
                      ? 'Connected as ' + user.google
                      : workspaceOnly
                        ? 'Sign in with a managed Google Workspace account.'
                        : 'Sign in with personal Gmail or Google Workspace.'
                  }
                >
                  {user.google ? (
                    <span className="sec-enabled">
                      <Check size={15} />
                      Connected
                    </span>
                  ) : (
                    <button className="ax-btn" onClick={() => go('google')}>
                      Link Google account
                    </button>
                  )}
                </Setting>
              )}
            </section>
          ) : step === 'codes' ? (
            <Backup codes={codes} username={user.username} done={close} />
          ) : step === 'disabled' ? (
            <div className="ax-form">
              <p>
                You no longer need an authenticator code to sign in. Your MFA backup codes have been revoked.
              </p>
              <button className="ax-btn ax-primary" onClick={close}>
                Back to workspace
              </button>
            </div>
          ) : reauthenticate ? (
            <div className="ax-form">
              <p>
                To change MFA settings, sign out and sign back in with Google. Then return here within five
                minutes.
              </p>
              <button className="ax-btn ax-primary" onClick={signOut}>
                Sign out to verify identity
              </button>
            </div>
          ) : (
            <form key={step} className="ax-form" onSubmit={submit}>
              {verifying ? (
                <Setup enrollment={enrollment} />
              ) : (
                <>
                  <p>
                    {linking
                      ? 'Verify your identity before continuing to Google. Link only a Google account you control.'
                      : step === 'mfaDisable'
                        ? 'This removes the extra sign-in check and invalidates all MFA backup codes. Your other sessions will end.'
                        : step === 'mfaRefresh'
                          ? 'This replaces all existing backup codes and signs you out on other devices.'
                          : 'Have an authenticator app ready. After setup, you’ll use it to sign in and your other sessions will end.'}
                  </p>
                  {password ? (
                    <>
                      <input type="hidden" name="username" value={user.username} autoComplete="username" />
                      <label>
                        Current password
                        <input
                          type="password"
                          name="currentPassword"
                          autoComplete="current-password"
                          minLength={12}
                          maxLength={128}
                          required
                        />
                      </label>
                    </>
                  ) : (
                    <p>If your last Google sign-in was over five minutes ago, sign out and sign in again.</p>
                  )}
                </>
              )}
              {needsFactor && (
                <label>
                  {verifying ? 'Authenticator code' : 'Authenticator or backup code'}
                  <input
                    type="text"
                    name="factor"
                    autoComplete="one-time-code"
                    autoCorrect="off"
                    spellCheck={false}
                    autoCapitalize="none"
                    inputMode={verifying ? 'numeric' : 'text'}
                    placeholder={verifying ? '6 digits' : '6 digits or a single-use backup code'}
                    pattern={verifying ? '[0-9]{6}' : undefined}
                    minLength={6}
                    maxLength={verifying ? 6 : 32}
                    required
                  />
                </label>
              )}
              {error && (
                <p role="alert" className="sec-error">
                  {error}
                </p>
              )}
              <div className="ax-actions">
                <button type="button" className="ax-link" onClick={() => go('home')} disabled={busy}>
                  Cancel
                </button>
                <button
                  className={'ax-btn ' + (step === 'mfaDisable' ? 'ax-danger' : 'ax-primary')}
                  disabled={busy}
                >
                  {busy
                    ? 'Please wait…'
                    : step === 'mfaBegin'
                      ? 'Continue'
                      : verifying
                        ? 'Enable MFA'
                        : linking
                          ? 'Continue with Google'
                          : headings[step]}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
