import React, { useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Inbox,
  Plus,
  Radio,
  ScanSearch,
  Search,
  ShieldCheck,
} from 'lucide-react'
import {
  Empty,
  Head,
  IconButton,
  Link,
  PanelHead,
  Select,
  Status,
  ago,
  currency,
  dateTime,
  elapsed,
  severities,
  statuses,
  tone,
  useWorkspace,
} from './core.jsx'

function NewButton() {
  const { show, permissions } = useWorkspace()
  if (!permissions.operates) return null
  return (
    <button className="ax-btn ax-primary" onClick={() => show('new')}>
      <Plus size={16} />
      New incident
    </button>
  )
}
export function NewIncident() {
  const { data, goto, act, busy } = useWorkspace()
  const [form, set] = useState({
    title: '',
    description: '',
    category: data.categories[0],
    severity: 'High',
    impact: '',
    variant: 'standard',
  })
  const field = (name) => ({ value: form[name], onChange: (e) => set({ ...form, [name]: e.target.value }) })
  return (
    <form
      className="ax-form"
      onSubmit={async (e) => {
        e.preventDefault()
        const result = await act(
          {
            action: 'create',
            ...form,
            category: form.category || undefined,
            title: form.title.trim(),
            impact: Number(form.impact),
          },
          'Incident created'
        )
        if (result?.createdId) goto('incidents/' + result.createdId)
      }}
    >
      <label>
        Incident title
        <input
          {...field('title')}
          placeholder="Summarize the operational issue"
          required
          minLength={4}
          maxLength={110}
        />
      </label>
      <label>
        Description
        <textarea
          {...field('description')}
          maxLength={450}
          rows={3}
          placeholder="What happened? Include order details or symptoms."
        />
      </label>
      <div className="ax-grid2">
        <label>
          Category
          <Select label="Category" options={data.categories} {...field('category')}>
            <option value="">Infer from text</option>
          </Select>
        </label>
        <label>
          Severity
          <Select label="Severity" options={severities} {...field('severity')} />
        </label>
        <label>
          Impact in USD
          <input type="number" min={0} max={100000000} placeholder="0" {...field('impact')} />
        </label>
        <label>
          Simulated evidence
          <Select label="Simulated evidence" {...field('variant')}>
            <option value="standard">Standard</option>
            <option value="alternate">Alternate cause</option>
            <option value="conflict">Conflicting records</option>
            <option value="incomplete">Missing records</option>
          </Select>
        </label>
      </div>
      <p>
        {form.category
          ? 'The selected category and evidence determine which synthetic records the investigation can retrieve.'
          : 'A keyword rule will choose a category from this description. If no rule matches, the demo uses ' +
            data.categories[0].toLowerCase() +
            '.'}
      </p>
      <button disabled={busy || form.title.trim().length < 4} className="ax-btn ax-primary">
        Create incident <ArrowUpRight size={15} />
      </button>
    </form>
  )
}
export function ActivityFeed({ items }) {
  const { data } = useWorkspace()
  if (!items.length) return <Empty title="No activity yet" icon={Activity} />
  return (
    <div className="ax-feed">
      {items.map((a) => {
        const Tag = a.incidentId ? Link : 'div'
        return (
          <Tag {...(a.incidentId ? { to: 'incidents/' + a.incidentId } : {})} key={a.id}>
            <span className="ax-tick" />
            <span>
              <strong>{a.action}</strong>
              <small>
                {a.incidentId && a.incidentId + ' · '}
                {a.actor}
              </small>
            </span>
            <time title={dateTime(a.at)}>{ago(a.at, data.now)}</time>
          </Tag>
        )
      })}
    </div>
  )
}

function Trend() {
  const { data } = useWorkspace()
  const [span, setSpan] = useState(7)
  const [active, choose] = useState(null)
  const today = new Date(data.now)
  today.setHours(0, 0, 0, 0)
  const days = Array.from({ length: span }, (_, i) => {
    const at = new Date(today),
      until = new Date(today)
    at.setDate(today.getDate() + i - span + 1)
    until.setDate(today.getDate() + i - span + 2)
    const count = (key) =>
      data.incidents.filter((item) => Date.parse(item[key]) >= at && Date.parse(item[key]) < until).length
    return {
      label: at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      opened: count('createdAt'),
      resolved: count('resolvedAt'),
    }
  })
  const ceiling = Math.max(2, ...days.flatMap((d) => [d.opened, d.resolved]))
  const y = (value) => 97 - (value / ceiling) * 90
  const x = (index) => (100 * index) / (span - 1)
  const points = (key) => days.map((day, i) => [x(i), y(day[key])].join(',')).join(' ')
  const current = days[active] || days.at(-1)
  return (
    <section className="ax-panel ax-trend">
      <PanelHead title="Incident activity">
        <Select
          aria-label="Chart date range"
          value={span}
          onChange={(e) => {
            setSpan(Number(e.target.value))
            choose(null)
          }}
        >
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
        </Select>
      </PanelHead>
      <div className="ax-chart-legend">
        <span>{current.label}</span>
        <i className="ax-green" />
        Opened <strong>{current.opened}</strong>
        <i className="ax-gray" />
        Resolved <strong>{current.resolved}</strong>
      </div>
      <div className="ax-chart">
        <div className="ax-ylabels">
          <span>{ceiling}</span>
          <span>{Math.round(ceiling / 2)}</span>
          <span>0</span>
        </div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="ax-fill" x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".2" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, Math.round(ceiling / 2), ceiling].map((n) => (
            <line
              key={n}
              x1={0}
              x2={100}
              y1={y(n)}
              y2={y(n)}
              stroke="#ffffff1a"
              strokeDasharray="2 4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <polygon fill="url(#ax-fill)" points={'0,98 ' + points('opened') + ' 100,98'} />
          <polyline
            points={points('opened')}
            stroke="currentColor"
            vectorEffect="non-scaling-stroke"
            strokeWidth={2}
            strokeLinejoin="round"
            fill="none"
          />
          <polyline
            points={points('resolved')}
            stroke="#bec5cc"
            strokeDasharray="5 5"
            vectorEffect="non-scaling-stroke"
            strokeWidth={1.8}
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
        <div className="ax-sample" style={{ left: x(active ?? span - 1) + '%' }}>
          <i style={{ top: y(current.opened) + '%' }} />
          <i style={{ top: y(current.resolved) + '%' }} />
        </div>
        <input
          type="range"
          min="0"
          max={span - 1}
          value={active ?? span - 1}
          aria-label="Explore incident counts by day"
          aria-valuetext={
            current.label + ', ' + current.opened + ' opened, ' + current.resolved + ' resolved'
          }
          onChange={(e) => choose(Number(e.target.value))}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse') {
              const b = e.currentTarget.getBoundingClientRect()
              choose(
                Math.min(span - 1, Math.max(0, Math.round(((e.clientX - b.left) / b.width) * (span - 1))))
              )
            }
          }}
          onPointerLeave={() => choose(null)}
        />
        <div className="ax-xlabels">
          {days.map(
            (d, i) =>
              Array.from({ length: span === 7 ? 7 : 5 }, (_, k) =>
                Math.round(((span - 1) * k) / (span === 7 ? 6 : 4))
              ).includes(i) && (
                <span key={d.label} style={{ left: x(i) + '%' }}>
                  {d.label}
                </span>
              )
          )}
        </div>
      </div>
    </section>
  )
}

function Distribution({ active }) {
  return (
    <section className="ax-panel ax-dist">
      <PanelHead title="Active by severity" />
      {severities.map((severity) => {
        const count = active.filter((i) => i.severity === severity).length
        return (
          <Link
            className={'ax-bar ax-' + tone(severity)}
            to={'incidents?severity=' + severity + '&status=Active'}
            key={severity}
          >
            <Status value={severity} plain />
            <span>
              <i style={{ width: (100 * count) / (active.length || 1) + '%' }} />
            </span>
            <code>{count}</code>
          </Link>
        )
      })}
    </section>
  )
}
export function Dashboard() {
  const { data, organization } = useWorkspace()
  const active = data.incidents.filter((i) => i.status !== 'Resolved')
  const closed = data.incidents.filter((i) => i.status === 'Resolved' && i.resolvedAt)
  const ttr =
    closed.reduce((total, i) => total + Date.parse(i.resolvedAt) - Date.parse(i.createdAt), 0) / closed.length
  const healthy = data.connectors.filter((c) => c.status === 'Connected').length
  const critical = active.filter((i) => i.severity === 'Critical').length
  const pending = active.filter((i) => i.status === 'Awaiting approval').length
  const running = active.filter((i) => i.status === 'Investigating').length
  return (
    <>
      <Head
        title="Operations overview"
        subtitle={
          organization.name +
          ' · ' +
          new Date(data.now).toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })
        }
      >
        <NewButton />
      </Head>
      <div className="ax-metrics ax-panel">
        {[
          ['Active incidents', active.length, critical + ' critical', 'incidents?status=Active', CircleAlert],
          ['Pending approvals', pending, running + ' investigating', 'approvals', ShieldCheck],
          [
            'Resolved',
            closed.length,
            Number.isFinite(ttr) ? elapsed(ttr) + ' avg. resolution' : 'No resolution data',
            'incidents?status=Resolved',
            CheckCheck,
          ],
          [
            'Systems online',
            healthy + ' / ' + data.connectors.length,
            data.telemetry.latency + ' ms latency',
            'connectors',
            Activity,
          ],
        ].map(([title, value, note, path, Icon]) => (
          <Link to={path} key={title}>
            <span>
              <Icon size={15} />
              {title}
            </span>
            <strong>{value}</strong>
            <small className={title === 'Active incidents' && critical ? 'ax-red' : ''}>{note}</small>
          </Link>
        ))}
      </div>
      <div className="ax-grid">
        <Trend />
        <Distribution active={active} />
      </div>
      <div className="ax-grid">
        <section className="ax-panel">
          <PanelHead title="Active incidents" to="incidents?status=Active" />
          <IncidentTable items={active.slice(0, 6)} compact />
        </section>
        <section className="ax-panel">
          <PanelHead title="Recent activity" to="audit" />
          <ActivityFeed items={data.audit.slice(0, 5)} />
        </section>
      </div>
      <section className="ax-panel">
        <PanelHead title="System health" to="connectors" link="Manage connectors">
          <code className="ax-desktop">
            {data.telemetry.rate.toLocaleString('en-US')} events/s · Simulated
          </code>
        </PanelHead>
        <div className="ax-health">
          {data.connectors.map((c) => (
            <Link key={c.id} to={'connectors?id=' + c.id}>
              <span>{c.name}</span>
              <Status value={c.status} plain />
            </Link>
          ))}
        </div>
      </section>
    </>
  )
}

export function Pagination({ page, setPage, total, size }) {
  if (total <= size) return null
  return (
    <div className="ax-pagination">
      <span>
        {page * size + 1}–{Math.min(total, (page + 1) * size)} of {total}
      </span>
      <IconButton
        title="Previous page"
        icon={ChevronLeft}
        disabled={!page}
        onClick={() => setPage(page - 1)}
      />
      <IconButton
        title="Next page"
        icon={ChevronRight}
        disabled={(page + 1) * size >= total}
        onClick={() => setPage(page + 1)}
      />
    </div>
  )
}
function IncidentTable({ items, compact, approvals }) {
  const { data } = useWorkspace()
  const [page, setPage] = useState(0)
  const size = 10
  const current = Math.min(page, Math.max(0, Math.ceil(items.length / size) - 1))
  if (!items.length)
    return <Empty title={approvals ? 'No matching decisions' : 'No matching incidents'} icon={Inbox} />
  return (
    <div className={'ax-table' + (compact ? ' ax-compact' : '')}>
      <div className="ax-table-head">
        <span>Incident</span>
        <span>Severity</span>
        <span>Status</span>
        {!compact && (
          <>
            <span>Owner</span>
            <span>Impact</span>
            <span>Updated</span>
          </>
        )}
      </div>
      {items.slice(current * size, (current + 1) * size).map((i) => (
        <Link to={'incidents/' + i.id} key={i.id} className="ax-table-row">
          <span className="ax-cell-title">
            <strong>{approvals ? i.action?.title || i.title : i.title}</strong>
            <small>
              <code>{i.id}</code> · {approvals ? i.title : i.category}
            </small>
          </span>
          <Status value={i.severity} plain />
          <span>
            <Status value={i.status} />
            {i.status === 'Investigating' && (
              <progress value={i.progress} max="100" aria-label="Investigation progress" />
            )}
          </span>
          {!compact && (
            <>
              <span>{i.assignee || 'Unassigned'}</span>
              <code>{currency(i.impact)}</code>
              <time title={dateTime(i.updatedAt)}>{ago(i.updatedAt, data.now)}</time>
            </>
          )}
        </Link>
      ))}
      <Pagination page={current} setPage={setPage} size={size} total={items.length} />
    </div>
  )
}
export function IncidentList() {
  const { data, page, query, permissions, busy, act, goto } = useWorkspace()
  const approvals = page === 'approvals',
    investigations = page === 'investigations'
  const [search, setSearch] = useState('')
  const [severity, setSeverity] = useState(query.get('severity') || 'All severities')
  const [status, setStatus] = useState(
    query.get('status') || (approvals ? 'Awaiting approval' : 'All statuses')
  )
  const [order, setOrder] = useState('Newest')
  const [category, setCategory] = useState('All categories')
  const items = data.incidents
    .filter((i) => {
      if (approvals && !['Awaiting approval', 'Rejected', 'Resolved'].includes(i.status)) return false
      if (severity !== 'All severities' && i.severity !== severity) return false
      if (category !== 'All categories' && i.category !== category) return false
      if (status !== 'All statuses' && (status === 'Active' ? i.status === 'Resolved' : i.status !== status))
        return false
      return [i.title, i.id, i.description, i.category, i.assignee, i.action?.title]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    })
    .sort((a, b) =>
      order === 'Highest impact'
        ? b.impact - a.impact
        : order === 'Severity'
          ? severities.indexOf(a.severity) - severities.indexOf(b.severity)
          : order === 'Last updated'
            ? Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
            : Date.parse(b.createdAt) - Date.parse(a.createdAt)
    )
  const running = data.incidents.filter((i) => i.status === 'Investigating')
  const title = approvals ? 'Approvals' : investigations ? 'Investigations' : 'Incidents'
  return (
    <>
      <Head
        title={title}
        subtitle={
          approvals
            ? 'Review evidence and authorize simulated changes.'
            : investigations
              ? 'Select an incident to run or review its investigation.'
              : 'Track exceptions across connected systems.'
        }
      >
        {!approvals && !investigations && permissions.operates && (
          <button
            className="ax-btn"
            disabled={busy}
            onClick={async () => {
              const result = await act({ action: 'detect' }, 'Simulated event detected')
              if (result?.createdId) goto('incidents/' + result.createdId)
            }}
          >
            <Radio size={15} />
            Simulate event
          </button>
        )}
        {!approvals && <NewButton />}
      </Head>
      {investigations && (
        <section className="ax-panel">
          <PanelHead title="In progress" to="workflows" link="Workflows" />
          {running.length ? (
            running.map((i) => (
              <Link key={i.id} className="ax-running" to={'incidents/' + i.id}>
                <ScanSearch size={18} />
                <span>
                  <strong>{i.title}</strong>
                  <small>{i.step}</small>
                </span>
                <progress max="100" value={i.progress} aria-label={i.title} />
                <code>{i.progress}%</code>
              </Link>
            ))
          ) : (
            <Empty title="No investigations running" icon={ScanSearch} />
          )}
        </section>
      )}
      <section className="ax-panel">
        <div className="ax-filters">
          <label className="ax-search-input">
            <Search size={15} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={'Search ' + title}
              placeholder={'Search ' + title.toLowerCase() + '…'}
            />
          </label>
          <Select
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={
              approvals
                ? ['All statuses', 'Awaiting approval', 'Resolved', 'Rejected']
                : ['All statuses', 'Active', ...statuses]
            }
          />
          <Select
            label="Severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            options={['All severities', ...severities]}
          />
          <Select
            label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            options={['All categories', ...data.categories]}
          />
          <Select
            label="Sort by"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
            options={['Newest', 'Last updated', 'Severity', 'Highest impact']}
          />
        </div>
        <IncidentTable
          items={items}
          approvals={approvals}
          key={[status, severity, category, search, order].join('|')}
        />
      </section>
    </>
  )
}
