import React, { createContext, useContext, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, LoaderCircle, Search } from 'lucide-react'
import { IconButton } from '../workspace/core.jsx'
export const Context = createContext(null)
export const useLive = () => useContext(Context)

export function Link({ to, children, ...rest }) {
  const { go, href } = useLive()
  return (
    <a
      {...rest}
      href={href(to)}
      onClick={(e) => {
        if (e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || e.button !== 0) return
        e.preventDefault()
        go(to)
      }}
    >
      {children}
    </a>
  )
}
export function PanelTitle({ title, children, to, link = 'View all' }) {
  return (
    <div className="ax-panel-head">
      <h2>{title}</h2>
      {children}
      {to && (
        <Link className="ax-link" to={to}>
          {link}
          <ArrowUpRight size={14} />
        </Link>
      )}
    </div>
  )
}
export function Action({ children, primary, danger, disabled, loading, ...rest }) {
  const { busy } = useLive()
  return (
    <button
      {...rest}
      className={'ax-btn' + (primary ? ' ax-primary' : danger ? ' ax-danger' : '')}
      disabled={busy || disabled}
    >
      {loading && <LoaderCircle size={15} className="ax-spin" />}
      {children}
    </button>
  )
}
export function SearchBox({ title, value, onChange, focus = false }) {
  return (
    <label className="ax-search-input">
      <Search size={15} />
      <input
        type="search"
        aria-label={title}
        placeholder={title + '…'}
        autoFocus={focus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
export function Paged({ items, size = 15, children }) {
  const [offset, setOffset] = useState(0)
  const index = Math.min(offset, Math.max(0, Math.ceil(items.length / size) - 1))
  const first = index * size
  return (
    <>
      {items.slice(first, first + size).map(children)}
      {items.length > size && (
        <div className="ax-pagination">
          {first + 1}–{Math.min(items.length, first + size)} of {items.length}
          <IconButton
            icon={ChevronLeft}
            title="Previous page"
            disabled={!index}
            onClick={() => setOffset(index - 1)}
          />
          <IconButton
            icon={ChevronRight}
            title="Next page"
            disabled={first + size >= items.length}
            onClick={() => setOffset(index + 1)}
          />
        </div>
      )}
    </>
  )
}
export function submit(callback) {
  return (e) => {
    e.preventDefault()
    return callback(Object.fromEntries(new FormData(e.currentTarget)), e.currentTarget)
  }
}
