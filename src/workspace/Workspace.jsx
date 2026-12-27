import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  Check,
  ChevronRight,
  ChevronsUpDown,
  CircleAlert,
  ClipboardCheck,
  FlaskConical,
  GitBranch,
  History,
  LayoutDashboard,
  Menu,
  Network,
  Plus,
  Search,
  ShieldCheck,
  Unplug,
  X,
  ScanSearch,
} from 'lucide-react'
import Brand from '../Brand.jsx'
import {
  WorkspaceContext,
  access,
  Empty,
  IconButton,
  initials,
  Link,
  Modal,
  Select,
  useSnapshot,
  useWorkspace,
} from './core.jsx'
import { Dashboard, IncidentList, NewIncident, ActivityFeed } from './Operations.jsx'
import { Incident } from './Incident.jsx'
import { Connectors, KnowledgeGraph, Workflows, Policies, Deployments } from './Systems.jsx'
import { Audit, Evaluation } from './Analysis.jsx'
import './workspace.css'

const sections = [
  [
    'Operations',
    [
      ['dashboard', 'Overview', LayoutDashboard, Dashboard],
      ['incidents', 'Incidents', CircleAlert, IncidentList],
      ['investigations', 'Investigations', ScanSearch, IncidentList],
      ['approvals', 'Approvals', ClipboardCheck, IncidentList],
    ],
  ],
  [
    'Infrastructure',
    [
      ['connectors', 'Connectors', Unplug, Connectors],
      ['knowledge-graph', 'Knowledge graph', Network, KnowledgeGraph],
      ['workflows', 'Workflows', GitBranch, Workflows],
      ['deployments', 'Deployments', Building2, Deployments],
    ],
  ],
  [
    'Governance',
    [
      ['policies', 'Policies', ShieldCheck, Policies],
      ['audit', 'Audit trail', History, Audit],
      ['evaluations', 'Evaluation lab', FlaskConical, Evaluation],
    ],
  ],
]
const pages = sections.flatMap(([, items]) => items)
const readRoute = () => {
  const [page, id] = window.location.pathname.split('/').slice(2)
  const query = new URLSearchParams(window.location.search)
  return { page: page || 'dashboard', id, tenant: query.get('tenant') || 'retail', query }
}

function Navigation() {
  const { data, page, show, organization } = useWorkspace()
  const counts = {
    incidents: data.incidents.filter((i) => i.status !== 'Resolved').length,
    investigations: data.incidents.filter((i) => i.status === 'Investigating').length,
    approvals: data.incidents.filter((i) => i.status === 'Awaiting approval').length,
  }
  return (
    <>
      <a className="ax-brand" href="/" aria-label="AxiomOps home">
        <Brand />
      </a>
      <button
        className="ax-tenant"
        onClick={() => show('tenant')}
        aria-label={'Switch workspace, ' + organization.name}
      >
        <span className="ax-square">{initials(organization.name)}</span>
        <span className="ax-elide">{organization.name}</span>
        <ChevronsUpDown size={14} />
      </button>
      <nav className="ax-nav" aria-label="Workspace navigation">
        {sections.map(([name, items]) => (
          <div key={name}>
            <div className="ax-eyebrow">{name}</div>
            {items.map(([path, label, Icon]) => (
              <Link key={path} to={path} aria-current={page === path ? 'page' : undefined}>
                <Icon size={16} />
                {label}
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
        <a className="ax-link" href="/">
          <ArrowLeft size={14} /> Back to website
        </a>
        <button onClick={() => show('profile')} className="ax-profile">
          <span className="ax-avatar">{initials(data.user.name)}</span>
          <span>
            <strong>{data.user.name}</strong>
            <small>{data.user.role}</small>
          </span>
          <ChevronsUpDown size={14} />
        </button>
      </div>
    </>
  )
}

function SearchDialog() {
  const { data, permissions, show } = useWorkspace()
  const [query, setQuery] = useState('')
  const input = useRef(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  const term = query.toLowerCase().trim()
  const hits = data.incidents.filter((item) =>
    [item.id, item.title, item.description, item.assignee, item.category, item.status, item.severity]
      .join(' ')
      .toLowerCase()
      .includes(term)
  )
  const shortcuts = pages.filter(([, title]) => title.toLowerCase().includes(term))
  return (
    <div
      className="ax-search-body"
      onKeyDown={(e) => {
        const targets = Array.from(e.currentTarget.querySelectorAll('input, a, button'))
        const i = targets.indexOf(e.target)
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          targets[(i + (e.key === 'ArrowDown' ? 1 : -1) + targets.length) % targets.length]?.focus()
        }
        if (e.key === 'Enter' && i === 0) targets[1]?.click()
      }}
    >
      <label className="ax-search-input">
        <Search size={16} />
        <input
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search"
          placeholder="Find incidents or jump to a page…"
        />
      </label>
      {hits.length > 0 && (
        <>
          <div className="ax-eyebrow">Incidents</div>
          {hits.slice(0, term ? 40 : 4).map((i) => (
            <Link className="ax-command" to={'incidents/' + i.id} key={i.id}>
              <code>{i.id}</code>
              <span>{i.title}</span>
              <ChevronRight size={15} />
            </Link>
          ))}
        </>
      )}
      {shortcuts.length > 0 && (
        <>
          <div className="ax-eyebrow">Go to</div>
          {shortcuts.map(([path, title, Icon]) => (
            <Link to={path} key={path} className="ax-command">
              <Icon size={16} />
              {title}
              <ArrowRight size={14} />
            </Link>
          ))}
        </>
      )}
      {!hits.length && !shortcuts.length && <Empty icon={Search} title="No matches found" />}
      {permissions.operates && (
        <button className="ax-command" onClick={() => show('new')}>
          <Plus size={16} />
          Create incident
          <ArrowRight size={14} />
        </button>
      )}
    </div>
  )
}

function UserDialog() {
  const { data, busy, act, show } = useWorkspace()
  const [role, setRole] = useState(data.user.role)
  const rights = access(role)
  return (
    <form
      className="ax-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await act({ action: 'role', role }, 'Role switched to ' + role)) show(null)
      }}
    >
      <p>{data.user.name} · Demo account</p>
      <label>
        Simulate a role
        <Select label="Role" options={data.roles} value={role} onChange={(e) => setRole(e.target.value)} />
      </label>
      <p>
        {rights.manages
          ? 'Can investigate and approve incidents, change policies and manage deployments.'
          : rights.decides
            ? 'Can review, approve and reject proposed actions.'
            : rights.operates
              ? 'Can create and investigate incidents, assign owners and sync connectors.'
              : 'Read-only access to operational data.'}{' '}
        This role applies across demo workspaces.
      </p>
      <button className="ax-btn ax-primary" disabled={busy || role === data.user.role}>
        Switch role
      </button>
    </form>
  )
}
function Dialogs({ dialog, toast, onClose }) {
  const { data, tenant, goto, permissions } = useWorkspace()
  const titles = {
    nav: 'Menu',
    search: 'Search workspace',
    profile: 'Account',
    new: 'New incident',
    tenant: 'Switch workspace',
    notifications: 'Notifications',
  }
  if (!titles[dialog]) return null
  return (
    <Modal key={dialog} toast={toast} title={titles[dialog]} onClose={onClose}>
      {dialog === 'nav' && (
        <div className="ax-menu">
          <Navigation />
        </div>
      )}
      {dialog === 'profile' && <UserDialog />}
      {dialog === 'search' && <SearchDialog />}
      {dialog === 'new' && <NewIncident />}
      {dialog === 'notifications' && (
        <div className="ax-dialog-list">
          <ActivityFeed items={data.audit.slice(0, 12)} />
          <Link to="audit" className="ax-btn">
            View audit trail <ArrowRight size={15} />
          </Link>
        </div>
      )}
      {dialog === 'tenant' && (
        <div className="ax-dialog-list">
          {data.tenants.map((item) => (
            <button key={item.id} className="ax-command" onClick={() => goto('dashboard', item.id)}>
              <span className="ax-square">{initials(item.name)}</span>
              <span>
                {item.name}
                <small>{item.domain}</small>
              </span>
              {tenant === item.id ? <Check size={16} /> : <ChevronRight size={16} />}
            </button>
          ))}
          {permissions.manages && (
            <Link to="deployments" className="ax-command">
              <Plus size={16} />
              Deploy workspace
              <ArrowRight size={15} />
            </Link>
          )}
        </div>
      )}
    </Modal>
  )
}

function Header({ title }) {
  const { show, id, data, tenant, error, page } = useWorkspace()
  const [seen, markSeen] = useState({})
  const unread = data.audit.length > 0 && seen[tenant] !== data.audit[0].id
  return (
    <div className="ax-top">
      <button className="ax-icon ax-mobile" aria-label="Open navigation" onClick={() => show('nav')}>
        <Menu size={19} />
      </button>
      <div className="ax-breadcrumb">
        <span className="ax-desktop">Workspace</span> <ChevronRight className="ax-desktop" size={13} />
        {id ? (
          <>
            <Link to={page}>{title}</Link>
            <ChevronRight size={13} />
            <strong>{id}</strong>
          </>
        ) : (
          <strong>{title}</strong>
        )}
      </div>
      <div className="ax-top-actions">
        <button className="ax-quick" aria-label="Search workspace" onClick={() => show('search')}>
          <Search size={15} />
          <span>Search</span>
          <kbd>Ctrl K</kbd>
        </button>
        <span
          title="All enterprise data is synthetic. Investigations use deterministic rules."
          className={'ax-live' + (error ? ' ax-lost' : '')}
        >
          <i />
          {error ? 'Offline' : 'Demo'}
          <span>{error ? '' : ' mode'}</span>
        </span>
        <button
          className="ax-icon"
          aria-label={'Notifications' + (unread ? ', unread' : '')}
          onClick={() => {
            markSeen({ ...seen, [tenant]: data.audit[0]?.id })
            show('notifications')
          }}
        >
          <Bell size={17} />
          {unread && <i />}
        </button>
      </div>
    </div>
  )
}
export default function Workspace() {
  const [route, setRoute] = useState(readRoute)
  const [dialog, show] = useState(null)
  const [toast, notify] = useState(null)
  const { tenant, page, id } = route
  const model = useSnapshot(tenant, notify)
  const { data, error, refresh } = model
  const [, title, , Section] = pages.find(([name]) => page === name) || [null, 'Page unavailable']
  const organization = data?.tenants.find((t) => t.id === tenant)
  const goto = useCallback(
    (path, target = tenant) => {
      const url = new URL('/app/' + path, window.location.origin)
      url.searchParams.set('tenant', target)
      history.pushState(null, '', url)
      setRoute(readRoute())
      show(null)
      window.scrollTo({ top: 0, behavior: 'instant' })
    },
    [tenant]
  )
  useEffect(() => {
    function back() {
      setRoute(readRoute())
      show(null)
    }
    function key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (document.querySelector('.ax-dialog[open]') && dialog !== 'search') return
        show(dialog === 'search' ? null : 'search')
      }
    }
    window.addEventListener('popstate', back)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('keydown', key)
    }
  }, [dialog])
  useEffect(() => {
    document.title = (id || title) + ' · AxiomOps'
    document.getElementById('ax-content')?.focus({ preventScroll: true })
  }, [route, title])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notify(null), toast.error ? 9000 : 4800)
    return () => clearTimeout(timer)
  }, [toast])
  const context = {
    ...route,
    ...model,
    organization,
    show,
    goto,
    notify,
    toast,
    permissions: access(data?.user.role),
  }
  return (
    <WorkspaceContext.Provider value={context}>
      <div className="ax-workspace">
        {!data ? (
          <div className="ax-loading" role="status">
            <a href="/">
              <Brand />
            </a>
            {error ? (
              <>
                <p>{error}</p>
                <div className="ax-actions">
                  <button className="ax-btn" onClick={refresh}>
                    Retry
                  </button>
                  <button className="ax-btn" onClick={() => goto('dashboard', 'retail')}>
                    Overview
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="ax-loading-bar" />
                <span>Loading workspace…</span>
              </>
            )}
          </div>
        ) : (
          <>
            <a className="ax-skip" href="#ax-content">
              Skip to content
            </a>
            <aside className="ax-side">
              <Navigation />
            </aside>
            <div className="ax-main">
              <Header title={title} />
              {error && (
                <div className="ax-alert ax-red" role="alert">
                  <CircleAlert size={16} />
                  Showing the last snapshot. Reconnecting…
                  <button className="ax-link" onClick={refresh}>
                    Retry now
                  </button>
                </div>
              )}
              <main className="ax-content" tabIndex={-1} id="ax-content">
                <div key={tenant + '/' + page + '/' + id + '?' + route.query.toString()} className="ax-page">
                  {id && page === 'incidents' ? (
                    <Incident />
                  ) : Section ? (
                    <Section />
                  ) : (
                    <Empty title="Page unavailable" icon={Activity}>
                      <Link className="ax-btn" to="dashboard">
                        Return to overview
                      </Link>
                    </Empty>
                  )}
                </div>
              </main>
            </div>
            <Dialogs dialog={dialog} toast={toast} onClose={() => show(null)} />
            {toast && (
              <div className="ax-toast" role={toast.error ? 'alert' : 'status'}>
                {toast.error ? (
                  <CircleAlert size={16} className="ax-red" />
                ) : (
                  <Check size={16} className="ax-green" />
                )}
                {toast.message}
                {toast.path && (
                  <Link className="ax-link" to={toast.path}>
                    View
                  </Link>
                )}
                <IconButton title="Dismiss" icon={X} onClick={() => notify(null)} />
              </div>
            )}
          </>
        )}
      </div>
    </WorkspaceContext.Provider>
  )
}
