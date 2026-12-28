import React, { useEffect, useRef, useState } from 'react'

export function Factor() {
  return (
    <label>
      Authenticator or backup code
      <input
        name="factor"
        autoComplete="one-time-code"
        autoFocus
        required
        maxLength={40}
        spellCheck={false}
        autoCapitalize="none"
      />
      <small>Use a fresh six-digit code or one unused backup code.</small>
    </label>
  )
}

export default function Google({ config, call, announce }) {
  const host = useRef(null)
  const factorForm = useRef(null)
  const [error, fail] = useState('')
  const [credential, save] = useState('')
  const [busy, wait] = useState(false)
  const [ready, setReady] = useState(false)
  const [expired, setExpired] = useState(false)
  const back = () => location.reload()
  async function finish(token, factor) {
    wait(true)
    fail('')
    try {
      await call('googleFinish', { credential: token, factor })
      announce()
      back()
    } catch (e) {
      if (e.status === 428) save(token)
      else {
        fail(e.message)
        if (e.status === 401) {
          save('')
          setExpired(true)
        } else factorForm.current?.elements.factor.focus()
      }
      wait(false)
    }
  }
  useEffect(() => {
    if (expired) return
    let active = true
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onerror = () => fail('Unable to load Google sign-in. Check your connection and try again.')
    script.onload = () => {
      if (!active) return
      try {
        const id = window.google.accounts.id
        id.initialize({
          client_id: config.clientId,
          nonce: config.nonce,
          ...(config.workspaceOnly ? { hd: '*' } : {}),
          callback: ({ credential }) => {
            if (active) finish(credential)
          },
        })
        id.renderButton(host.current, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          text: 'continue_with',
          width: Math.min(360, host.current.offsetWidth),
        })
        setReady(true)
      } catch {
        script.onerror()
      }
    }
    document.head.append(script)
    return () => {
      active = false
      script.remove()
    }
  }, [config, expired])
  if (expired)
    return (
      <>
        <p role="alert" className="entry-error">
          {error}
        </p>
        <button className="entry-go" autoFocus onClick={back}>
          {config.link ? 'Back to workspace' : 'Restart Google sign-in'}
        </button>
      </>
    )
  return (
    <>
      <p>
        {credential
          ? 'Enter your AxiomOps code to finish signing in.'
          : config.link
            ? 'Select the Google account you own and want to link. This signs you out on other devices.'
            : config.workspaceOnly
              ? 'Use your managed Google Workspace account.'
              : 'Use a personal Gmail or managed Google Workspace account.'}
      </p>
      {!config.link && !credential && (
        <p>
          Already have a password account? Sign in with your password and link Google in Account security
          first. Otherwise, your first Google sign-in creates a separate workspace.
        </p>
      )}
      {error && (
        <p role="alert" className="entry-error">
          {error}
        </p>
      )}
      {!ready && !error && <p role="status">Connecting to Google…</p>}
      {!credential && (
        <p>
          Google shares your basic profile and verified email for sign-in.{' '}
          <a href="/privacy.html" target="_blank" rel="noreferrer">
            Privacy notice
          </a>
        </p>
      )}
      <div ref={host} hidden={!!credential || busy} />
      {credential ? (
        <form
          ref={factorForm}
          onSubmit={(e) => {
            e.preventDefault()
            if (busy) return
            const field = e.currentTarget.elements.factor
            finish(credential, field.value)
            field.value = ''
          }}
        >
          <Factor />
          <button className="entry-go" disabled={busy}>
            Verify and sign in
          </button>
        </form>
      ) : (
        busy && <p role="status">Verifying your identity…</p>
      )}
      <div className="entry-other">
        <button disabled={busy} onClick={back}>
          {config.link ? 'Back to workspace' : 'Back to sign in'}
        </button>
      </div>
    </>
  )
}
