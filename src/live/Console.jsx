import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  ChevronRight,
  ChevronsUpDown,
  CircleAlert,
  ClipboardCheck,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ScanSearch,
  Unplug,
  Users,
  X,
} from 'lucide-react'
import Brand from '../Brand.jsx'
import { IconButton, Empty, Modal, initials } from '../workspace/core.jsx'
import { Context, Link, SearchBox, Action, submit, useLive } from './ui.jsx'
import { Dashboard, Incidents, NewCase, Audit, Feed } from './Overview.jsx'
import Case from './Case.jsx'
import Sources from './Sources.jsx'
import { Team, Policies } from './Team.jsx'
import '../workspace/workspace.css'
import '../workspace/pipeline.css'
import './console.css'

const sections = [
  [
    'Operations',
    [
      ['dashboard', 'Overview', LayoutDashboard, Dashboard],
      ['incidents', 'Incidents', CircleAlert, Incidents],
      ['investigations', 'Investigations', ScanSearch, Incidents],
      ['approvals', 'Approvals', ClipboardCheck, Incidents],
    ],
  ],
  [
    'Workspace',
    [
      ['connectors', 'Connectors', Unplug, Sources],
      ['team', 'Team', Users, Team],
      ['policies', 'Policies', ShieldCheck, Policies],
      ['audit', 'Audit trail', History, Audit],
    ],
  ],
]
const pages = sections.flatMap(([, items]) => items)
function readRoute() {
  const [, , page, id] = location.pathname.split('/')
  return { page: page || 'dashboard', id, query: new URLSearchParams(location.search) }
}

function Navigation() {
  const { user, data, page, show } = useLive()
  const { workspace: w, incidents } = data
  const counts = {
    incidents: incidents.filter((i) => i.status !== 'Resolved').length,
    investigations: incidents.filter((i) => ['Open', 'Rejected'].includes(i.status)).length,
    approvals: incidents.filter((i) => i.status === 'Awaiting approval').length,
  }
  return (
    <>
      <a className="ax-brand" href="/" aria-label="AxiomOps home">
        <Brand />
      </a>
      <button className="ax-tenant" onClick={() => show('Switch workspace')}>
        <span className="ax-square">{initials(w.name)}</span>
        <span className="ax-elide">{w.name}</span>
        <ChevronsUpDown size={14} />
      </button>
      <nav className="ax-nav" aria-label="Workspace navigation">
        {sections.map(([group, items]) => (
          <div key={group}>
            <div className="ax-eyebrow">{group}</div>
            {items.map(([path, title, Icon]) => (
              <Link key={path} to={path} aria-current={page === path ? 'page' : undefined}>
                <Icon size={16} />
                {title}
                {counts[path] > 0 && (
                  <span className={'ax-count' + (path === 'approvals' ? ' ax-flag' : '')}>
                    {counts[path]}
                  </span>
                )}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="ax-nav-foot">
        <a href="/" className="ax-link">
          <ArrowLeft size={14} />
          Back to website
        </a>
        <button className="ax-profile" onClick={() => show('Account')}>
          <span className="ax-avatar">{initials(user.name)}</span>
          <span className="ax-elide">
            {user.name}
            <small>{w.role}</small>
          </span>
          <ChevronsUpDown size={14} />
        </button>
      </div>
    </>
  )
}
function Finder() {
  const { data } = useLive()
  const [value, change] = useState('')
  const query = value.toLowerCase().trim()
  const matches = data.incidents
    .filter((i) =>
      [i.id, i.title, i.description, i.status, i.source, i.externalId].join(' ').toLowerCase().includes(query)
    )
    .slice(0, query ? 30 : 4)
  const other = pages.filter(([, title]) => title.toLowerCase().includes(query))
  return (
    <div
      className="ax-search-body"
      onKeyDown={(e) => {
        const items = Array.from(e.currentTarget.querySelectorAll('input,a'))
        const index = items.indexOf(e.target)
        if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault()
          items[(index + items.length + (e.key === 'ArrowDown' ? 1 : -1)) % items.length].focus()
        } else if (e.key === 'Enter' && index === 0) items[1]?.click()
      }}
    >
      <SearchBox title="Search incidents or pages" value={value} onChange={change} focus />
      {matches.length > 0 && <div className="ax-eyebrow">Incidents</div>}
      {matches.map((i) => (
        <Link key={i.id} to={'incidents/' + i.id} className="ax-command">
          <code>{i.id}</code>
          <span>{i.title}</span>
          <ArrowRight size={14} />
        </Link>
      ))}
      {other.length > 0 && <div className="ax-eyebrow">Go to</div>}
      {other.map(([path, title, Icon]) => (
        <Link key={path} className="ax-command" to={path}>
          <Icon size={15} />
          {title}
          <ArrowRight size={14} />
        </Link>
      ))}
      {!other.length && !matches.length && <Empty title="No matching incidents or pages" icon={Search} />}
    </div>
  )
}
function Switcher() {
  const { data, act, switchTo, go } = useLive()
  return (
    <>
      <div className="ax-dialog-list">
        {data.workspaces.map((w) => (
          <button key={w.id} className="ax-command" onClick={() => switchTo(w.id)}>
            <span className="ax-square">{initials(w.name)}</span>
            <span>
              {w.name}
              <small>{w.role}</small>
            </span>
            {w.id === data.workspace.id ? <Check size={15} /> : <ChevronRight size={15} />}
          </button>
        ))}
      </div>
      <form
        className="ax-form ax-assign"
        onSubmit={submit(async ({ name }) => {
          const result = await act('workspace', { name }, 'Workspace created')
          if (result) go('dashboard', result.workspace.id)
        })}
      >
        <label>
          New workspace name
          <input name="name" required minLength={2} maxLength={60} placeholder="Workspace name" />
        </label>
        <Action primary>
          <Plus size={15} />
          Create workspace
        </Action>
      </form>
    </>
  )
}
function Header({ title }) {
  const { show, data, id, page, refresh, offline, busy, reading } = useLive()
  const [seen, mark] = useState(null)
  return (
    <header className="ax-top">
      <button className="ax-icon ax-mobile" onClick={() => show('Menu')} aria-label="Open navigation">
        <Menu size={19} />
      </button>
      <div className="ax-breadcrumb">
        <span className="ax-desktop">Workspace</span>
        <ChevronRight size={13} className="ax-desktop" />
        {id && page === 'incidents' ? (
          <>
            <Link to="incidents">{title}</Link>
            <ChevronRight size={13} />
            <strong>{id}</strong>
          </>
        ) : (
          <strong>{title}</strong>
        )}
      </div>
      <div className="ax-top-actions">
        <button className="ax-quick" aria-label="Search workspace" onClick={() => show('Search workspace')}>
          <Search size={15} />
          <span>Search</span>
          <kbd aria-hidden="true" data-shortcut="Ctrl K" />
        </button>
        <span
          className={'ax-live' + (offline ? ' ax-lost' : '')}
          title="Refreshes automatically while this tab is active"
        >
          <i />
          {offline ? 'Offline' : 'Live'}
        </span>
        <button
          className="ax-icon"
          onClick={() => refresh()}
          disabled={reading || busy}
          title="Refresh workspace"
          aria-label="Refresh workspace"
        >
          <RefreshCw size={15} className={reading ? 'ax-spin' : ''} />
        </button>
        <button
          className="ax-icon"
          onClick={() => {
            mark(data.audit[0]?.id)
            show('Recent activity')
          }}
          aria-label="Recent activity"
        >
          <Bell size={17} />
          {data.audit.length > 0 && seen !== data.audit[0].id && <i />}
        </button>
      </div>
    </header>
  )
}
function Dialogs({ dialog, signOut, account }) {
  const { user, show, data } = useLive()
  if (!dialog) return null
  return (
    <Sheet key={dialog} title={dialog} close={() => show(null)}>
      {dialog === 'Menu' && (
        <div className="ax-menu">
          <Navigation />
        </div>
      )}
      {dialog === 'Account' && (
        <div className="ax-form">
          <h3>{user.name}</h3>
          <p>
            @{user.username} · {data.workspace.role} at {data.workspace.name}
          </p>
          <Link className="ax-btn" to="team">
            <Users size={16} />
            Workspace team
          </Link>
          {account && (
            <Action
              onClick={() => {
                show(null)
                account()
              }}
            >
              <ShieldCheck size={16} />
              Account security
            </Action>
          )}
          <Action onClick={() => signOut()}>
            <LogOut size={15} />
            Sign out
          </Action>
        </div>
      )}
      {dialog === 'Switch workspace' && <Switcher />}
      {dialog === 'Search workspace' && <Finder />}
      {dialog === 'New incident' && <NewCase />}
      {dialog === 'Recent activity' && (
        <div className="ax-dialog-list">
          <Feed items={data.audit.slice(0, 12)} />
          <Link className="ax-btn" to="audit">
            View audit trail <ArrowRight size={15} />
          </Link>
        </div>
      )}
    </Sheet>
  )
}
function Sheet({ title, close, children }) {
  const { error, clearError, busy } = useLive()
  return (
    <Modal
      title={title}
      toast={error && { error: true, message: error }}
      onClose={() => {
        if (!busy) {
          clearError()
          close()
        }
      }}
    >
      {children}
    </Modal>
  )
}
export default function Console({ user, initial, api, signOut, account }) {
  const [data, replace] = useState(initial)
  const [route, update] = useState(readRoute)
  const [dialog, setDialog] = useState(null)
  const [toast, notify] = useState('')
  const [error, report] = useState('')
  const [offline, setOffline] = useState('')
  const [revoked, setRevoked] = useState(false)
  const latest = useRef(initial)
  const [reading, setReading] = useState(false)
  const [pending, setPending] = useState(null)
  const lock = useRef(false)
  const read = useRef(0)
  const { page, id } = route
  const [, title, , View] = pages.find(([path]) => path === page) || [null, 'Page unavailable']
  const { workspace: w } = data
  const busy = !!pending
  function show(next) {
    report('')
    setDialog(next)
  }
  function href(to, workspaceId = w.id) {
    const url = new URL('/app/' + to, location.origin)
    url.searchParams.set('workspace', workspaceId)
    return url.pathname + url.search
  }
  function go(to, workspaceId) {
    history.pushState(null, '', href(to, workspaceId))
    update(readRoute())
    show(null)
  }
  async function act(action, params = {}, message) {
    if (lock.current) return
    lock.current = true
    read.current++
    setReading(false)
    setPending({ action, ...(params.id && { id: params.id }) })
    report('')
    notify('')
    try {
      const result = await api(action, { workspaceId: w.id, ...params })
      const { webhook, ...clean } = result
      if (clean.user?.id !== user.id) {
        location.replace('/app/dashboard')
        return
      }
      latest.current = clean
      replace(clean)
      setOffline('')
      if (message) notify(message)
      return result
    } catch (e) {
      if (e.status === 403) void refreshAccess()
      report(e.message || 'The request failed. Please retry.')
    } finally {
      lock.current = false
      setPending(null)
    }
  }
  async function switchTo(workspaceId) {
    if (w.id === workspaceId || (await act('state', { workspaceId }))) go('dashboard', workspaceId)
  }
  const refreshAccess = useCallback(async () => {
    const sequence = ++read.current
    try {
      const next = await api('state', { workspaceId: w.id })
      if (sequence !== read.current) return
      if (next.user?.id !== user.id) {
        location.replace('/app/dashboard')
        return
      }
      if (next.workspace.role !== latest.current.workspace.role) {
        location.reload()
        return
      }
      if (next.audit[0]?.id !== latest.current.audit[0]?.id && !document.querySelector('.ax-dialog[open]')) {
        const item = next.audit[0]
        if (item) notify([item.incidentId, item.event].filter(Boolean).join(' · '))
      }
      latest.current = next
      replace(next)
      setOffline('')
    } catch (e) {
      if (read.current !== sequence) return
      if (e.status === 403) setRevoked(true)
      else setOffline(e.message || 'Could not refresh this workspace.')
    } finally {
      if (read.current === sequence) setReading(false)
    }
  }, [api, w.id, user.id])
  const refresh = useCallback(async () => {
    if (lock.current || document.hidden) return
    setReading(true)
    await refreshAccess()
  }, [refreshAccess])
  useEffect(() => {
    if (revoked) return
    const timer = setInterval(refresh, 45000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      read.current++
    }
  }, [refresh, revoked])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notify(''), 4500)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    function back() {
      const next = readRoute()
      if (next.query.get('workspace') !== w.id) {
        location.reload()
        return
      }
      update(next)
      show(null)
    }
    function key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (dialog === 'Search workspace') show(null)
        else if (!document.querySelector('.ax-dialog[open]')) show('Search workspace')
      }
    }
    window.addEventListener('popstate', back)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('keydown', key)
    }
  }, [dialog, w.id])
  useEffect(() => {
    document.title = (id || title) + ' · ' + w.name + ' · AxiomOps'
    document.getElementById('ax-content')?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [route, w.name, title, id])
  if (revoked)
    return (
      <main className="ax-workspace">
        <div className="ax-loading" role="alert">
          <Brand />
          <p>Your access to this workspace has changed.</p>
          <a href="/app/dashboard" className="ax-btn">
            Go to your workspace
          </a>
        </div>
      </main>
    )
  const context = {
    ...route,
    user,
    data,
    act,
    href,
    go,
    switchTo,
    show,
    refresh,
    busy,
    reading,
    offline,
    pending,
    error,
    clearError: () => report(''),
    notify,
    owner: w.role === 'Owner',
    write: ['Owner', 'Operator'].includes(w.role),
  }
  return (
    <Context.Provider value={context}>
      <div className="ax-workspace live-console">
        <a href="#ax-content" className="ax-skip">
          Skip to content
        </a>
        <aside className="ax-side">
          <Navigation />
        </aside>
        <div className="ax-main">
          <Header title={title} />
          {offline && (
            <div role="alert" className="ax-alert ax-red">
              <CircleAlert size={16} />
              {offline} Showing your last refresh.
              <button className="ax-link" onClick={refresh}>
                Retry
              </button>
            </div>
          )}
          <main className="ax-content" id="ax-content" tabIndex={-1}>
            <div key={w.id + page + id + route.query.toString()} className="ax-page">
              {page === 'incidents' && id ? (
                <Case />
              ) : View ? (
                <View />
              ) : (
                <Empty title="Page unavailable">
                  <Link to="dashboard" className="ax-btn">
                    Return to overview
                  </Link>
                </Empty>
              )}
            </div>
          </main>
        </div>
        <Dialogs dialog={dialog} signOut={signOut} account={account} />
        {(toast || error) && !dialog && (
          <div className={'ax-toast' + (error ? ' lv-error' : '')} role={error ? 'alert' : 'status'}>
            {error ? <CircleAlert size={16} className="ax-red" /> : <Check size={16} className="ax-green" />}
            <span>{error || toast}</span>
            <IconButton
              title="Dismiss notification"
              icon={X}
              onClick={() => {
                report('')
                notify('')
              }}
            />
          </div>
        )}
      </div>
    </Context.Provider>
  )
}
