import { request } from '../transport'
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, CircleAlert, LoaderCircle, X } from 'lucide-react'

export const WorkspaceContext = createContext(null)
export const useWorkspace = () => useContext(WorkspaceContext)
export const severities = ['Critical', 'High', 'Medium', 'Low']
export const statuses = ['Open', 'Investigating', 'Awaiting approval', 'Blocked', 'Rejected', 'Resolved']
export const currency = (n) =>
  Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
export const dateTime = (date) =>
  date
    ? new Date(date).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
    : 'Never'
export const elapsed = (ms) =>
  ms < 60000
    ? Math.max(0, Math.round(ms / 1000)) + 's'
    : ms < 3600000
      ? Math.floor(ms / 60000) + 'm'
      : ms < 86400000
        ? Math.floor(ms / 3600000) + 'h ' + Math.floor((ms % 3600000) / 60000) + 'm'
        : Math.floor(ms / 86400000) + 'd'
export const ago = (date, now) =>
  !date
    ? 'Never'
    : Date.parse(now) - Date.parse(date) < 60000
      ? 'Just now'
      : elapsed(Date.parse(now) - Date.parse(date)) + ' ago'
export const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
export const tone = (value) =>
  ({
    Critical: 'red',
    High: 'amber',
    Medium: 'yellow',
    Low: 'gray',
    Resolved: 'green',
    Investigating: 'blue',
    'Awaiting approval': 'amber',
    Rejected: 'red',
    Blocked: 'red',
    Connected: 'green',
    Offline: 'red',
    Published: 'green',
  })[value] || 'gray'
export function access(role) {
  const manages = role === 'Administrator' || role === 'Operations Manager'
  return { manages, decides: manages || role === 'Approver', operates: manages || role === 'Analyst' }
}
export async function api(url, action, signal) {
  const response = await request('/api/' + url, {
    cache: 'no-store',
    signal,
    ...(action && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(action),
    }),
  })
  if (!(response.headers.get('content-type') || '').includes('application/json'))
    throw new Error('The demo API is unavailable. Start the AxiomOps server and try again.')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Could not reach the workspace.')
  return data
}

export function useSnapshot(tenant, notify) {
  const [snapshot, setSnapshot] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const sequence = useRef(0)
  const previous = useRef(null)
  const data = snapshot?.tenant === tenant ? snapshot : null
  const running = Boolean(data?.incidents.some((i) => i.status === 'Investigating'))
  const reading = useRef(null)
  const latestTenant = useRef(tenant)
  const commit = useCallback(
    (value, showChanges) => {
      const before = previous.current
      if (before?.tenant === value.tenant && showChanges) {
        const byId = new Map(before.incidents.map((i) => [i.id, i]))
        const changes = value.incidents.filter((i) => !byId.has(i.id) || byId.get(i.id).status !== i.status)
        if (changes.length) {
          const next = changes[0]
          notify({
            message: next.id + ' · ' + (byId.has(next.id) ? next.status : 'New incident'),
            path: 'incidents/' + next.id,
          })
        }
      }
      previous.current = value
      setSnapshot(value)
      setError('')
    },
    [notify]
  )
  const refresh = useCallback(async () => {
    if (document.hidden || (lock.current && latestTenant.current === tenant) || reading.current === tenant)
      return
    reading.current = tenant
    latestTenant.current = tenant
    const index = ++sequence.current
    try {
      const value = await api('state?tenant=' + encodeURIComponent(tenant), null, AbortSignal.timeout(9000))
      if (index === sequence.current) commit(value, true)
    } catch (e) {
      if (index === sequence.current) setError(e.message || 'Connection interrupted')
    } finally {
      if (reading.current === tenant) reading.current = null
    }
  }, [tenant, commit])
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, error ? 10000 : running ? 1000 : 5000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      sequence.current++
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refresh, running, Boolean(error)])
  async function act(payload, message) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    const index = ++sequence.current
    try {
      const result = await api('action', { tenant, ...payload }, AbortSignal.timeout(15000))
      if (sequence.current !== index) return
      commit(result, false)
      if (message) notify({ message })
      return result
    } catch (e) {
      if (sequence.current === index) notify({ message: e.message || 'Action failed.', error: true })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { data, error, busy, refresh, act }
}
export function Link({ to, children, ...rest }) {
  const { goto, tenant } = useWorkspace()
  const dest = '/app/' + to + (to.includes('?') ? '&' : '?') + 'tenant=' + encodeURIComponent(tenant)
  return (
    <a
      {...rest}
      href={dest}
      onClick={(e) => {
        if (e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || e.button !== 0) return
        e.preventDefault()
        goto(to)
      }}
    >
      {children}
    </a>
  )
}
export function IconButton({ title, icon: Icon, ...rest }) {
  return (
    <button className="ax-icon" type="button" title={title} aria-label={title} {...rest}>
      <Icon size={17} />
    </button>
  )
}
export function Status({ value, plain = false }) {
  return (
    <span className={'ax-status ax-' + tone(value) + (plain ? ' ax-plain' : '')}>
      {value === 'Investigating' ? <LoaderCircle className="ax-spin" size={12} /> : <i />}
      {value}
    </span>
  )
}
export function Select({ label, options, children, ...rest }) {
  return (
    <span className="ax-select">
      <select aria-label={label} {...rest}>
        {options?.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown aria-hidden size={14} />
    </span>
  )
}
export function Head({ title, subtitle, children }) {
  return (
    <header className="ax-page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="ax-actions">{children}</div>}
    </header>
  )
}
export function PanelHead({ title, to, children, link = 'View all' }) {
  return (
    <div className="ax-panel-head">
      <h2>{title}</h2>
      {children}
      {to && (
        <Link to={to} className="ax-link">
          {link} <ArrowUpRight size={14} />
        </Link>
      )}
    </div>
  )
}
export function Empty({ title, children, icon: Icon = Check }) {
  return (
    <div className="ax-empty">
      <Icon size={22} />
      <strong>{title}</strong>
      {children}
    </div>
  )
}
export function Modal({ title, children, onClose, wide, toast }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = old
    }
  }, [])
  return (
    <dialog
      className={'ax-dialog' + (wide ? ' ax-wide' : '')}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="ax-dialog-inner">
        <div className="ax-panel-head">
          <h2>{title}</h2>
          <IconButton title="Close dialog" icon={X} onClick={onClose} />
        </div>
        {toast?.error && (
          <div className="ax-alert ax-red" role="alert">
            <CircleAlert size={16} />
            {toast.message}
          </div>
        )}
        {children}
      </div>
    </dialog>
  )
}
export function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
