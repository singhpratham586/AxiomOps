import React, { useEffect, useRef, useState } from 'react'
import { Cpu, Sparkles } from 'lucide-react'
import { Modal } from '../workspace/core.jsx'
import { Action, submit, useLive } from './ui.jsx'

function modelInput(item) {
  // Evidence notes are appended to the description. Keep the most recent ones
  // alongside the original report within the local model's context budget.
  const text = (item.description || '').trim().replace(/\s+/g, ' ')
  const description = text.length > 1050 ? text.slice(0, 610) + ' … ' + text.slice(-430) : text
  return { title: item.title, severity: item.severity, description }
}

function Progress({ message }) {
  const percent = message.match(/(\d+)%$/)
  return (
    <>
      <strong role="status">
        <Cpu size={15} aria-hidden="true" /> {message}
      </strong>
      {percent && <progress aria-label="Loading model" value={Number(percent[1])} max={100} />}
      <p>Keep this tab open. You can cancel without changing the incident.</p>
    </>
  )
}

export default function Draft({ item, close }) {
  const { act, busy, error, clearError } = useLive()
  const [draft, setDraft] = useState(null)
  const [message, setMessage] = useState('')
  const [problem, setProblem] = useState('')
  const [reviewed, check] = useState(false)
  const job = useRef(null)
  const input = modelInput(item)

  useEffect(() => () => job.current?.abort(), [])
  function dismiss() {
    if (busy) return
    job.current?.abort()
    clearError()
    close()
  }
  async function start(event) {
    event.preventDefault()
    if (job.current) return
    const controller = new AbortController()
    const { signal } = controller
    job.current = controller
    setProblem('')
    setMessage('Preparing local model…')
    try {
      const { generate } = await import('./generate.js')
      if (signal.aborted) return
      const result = await generate(input, {
        signal,
        onProgress: (status) => {
          if (!signal.aborted) setMessage(status)
        },
      })
      if (!signal.aborted) setDraft(result)
    } catch (err) {
      if (!signal.aborted) setProblem(err.message || 'Generation failed. Retry or prepare a manual proposal.')
    } finally {
      job.current = null
      if (!signal.aborted) setMessage('')
    }
  }
  return (
    <Modal
      title={draft ? 'Review AI proposal' : 'Generate an investigation'}
      wide
      onClose={dismiss}
      toast={error && { error: true, message: error }}
    >
      {draft ? (
        <form
          className="ax-form"
          onSubmit={submit(async ({ cause, plan }) => {
            if (!reviewed || busy) return
            const result = await act(
              'propose',
              {
                id: item.id,
                version: item.version,
                cause,
                plan,
                origin: 'qwen',
              },
              'Proposal submitted for approval'
            )
            if (result) close()
          })}
        >
          <p role="status">
            <code>{item.id}</code> · Qwen2.5 generated this draft. Check the evidence, correct unsupported
            claims and confirm how to verify or roll back the change.
          </p>
          {draft.check && (
            <p>
              <strong>Runbook cross-check</strong> · {draft.check}
            </p>
          )}
          <details>
            <summary>Review source evidence</summary>
            <div className="lv-preview" tabIndex={0}>
              <strong>{item.title}</strong>
              <small>Severity · {item.severity}</small>
              {item.description || 'No description provided.'}
            </div>
          </details>
          <label>
            Likely cause
            <textarea
              name="cause"
              rows={3}
              minLength={3}
              maxLength={500}
              required
              defaultValue={draft.cause}
              onChange={() => check(false)}
              readOnly={busy}
            />
          </label>
          <label>
            Resolution plan
            <textarea
              name="plan"
              rows={6}
              minLength={3}
              maxLength={1400}
              required
              defaultValue={draft.plan}
              onChange={() => check(false)}
              readOnly={busy}
            />
          </label>
          <label className="lv-check">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => check(e.target.checked)}
              required
              disabled={busy}
            />
            I’ve reviewed the proposed cause and plan against the evidence.
          </label>
          <div className="ax-actions">
            <button type="button" className="ax-link" disabled={busy} onClick={dismiss}>
              Discard draft
            </button>
            <Action primary disabled={!reviewed} loading={busy}>
              Submit for approval
            </Action>
          </div>
        </form>
      ) : message ? (
        <section className="ax-form">
          <Progress message={message} />
          <Action type="button" onClick={dismiss}>
            Cancel generation
          </Action>
        </section>
      ) : (
        <form className="ax-form" onSubmit={start}>
          <p>
            Qwen2.5 0.5B Instruct runs in your browser. The first run downloads a 491 MB model from Hugging
            Face. Your browser can cache it for future use. A desktop browser is recommended.
          </p>
          <div className="lv-preview" tabIndex={0}>
            <strong>
              {item.id} · {input.title}
            </strong>
            <small>Severity · {input.severity}</small>
            {input.description || 'No description provided.'}
          </div>
          <p>
            The model reads the text above on this device. Only a proposal you choose to submit is saved to
            your workspace.
          </p>
          {problem && (
            <p role="alert" className="ax-red">
              {problem}
            </p>
          )}
          <label className="lv-check">
            <input type="checkbox" required />I agree to download the model if needed and run it on this
            device.
          </label>
          <div className="ax-actions">
            <button type="button" className="ax-link" onClick={dismiss}>
              Cancel
            </button>
            <Action primary>
              <Sparkles size={15} />
              {problem ? 'Retry generation' : 'Generate draft'}
            </Action>
          </div>
        </form>
      )}
    </Modal>
  )
}
