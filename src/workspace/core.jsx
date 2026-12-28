import React, { useEffect, useRef } from 'react'
import { Check, ChevronDown, CircleAlert, LoaderCircle, X } from 'lucide-react'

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
    Approved: 'green',
    Resolved: 'green',
    Investigating: 'blue',
    'Awaiting approval': 'amber',
    Rejected: 'red',
    Blocked: 'red',
    Connected: 'green',
    Offline: 'red',
    Published: 'green',
  })[value] || 'gray'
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
