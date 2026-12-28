import React, { useState } from 'react'
import {
  Activity,
  ArrowRight,
  CheckCheck,
  CircleAlert,
  Download,
  FileInput,
  History,
  Inbox,
  Plus,
  ShieldCheck,
  Unplug,
  Users,
} from 'lucide-react'
import { Head, Status, Select, Empty, severities, ago, dateTime, download, tone } from '../workspace/core.jsx'
import { Action, Link, Paged, PanelTitle, SearchBox, submit, useLive } from './ui.jsx'

const statuses = ['Open', 'Awaiting approval', 'Approved', 'Rejected', 'Resolved']
const fields = (item) =>
  [item.id, item.title, item.description, item.source, item.externalId, item.findings?.cause]
    .join(' ')
    .toLowerCase()
function NewButton() {
  const { show, write } = useLive()
  return (
    write && (
      <button className="ax-btn ax-primary" onClick={() => show('New incident')}>
        <Plus size={16} />
        New incident
      </button>
    )
  )
}
export function NewCase() {
  const { act, go, data, busy } = useLive()
  return (
    <form
      className="ax-form"
      onSubmit={submit(async (params) => {
        const next = await act('create', params, 'Incident created')
        if (next) {
          const created =
            next.createdId ||
            next.incidents.find(
              (i) => !data.incidents.some((old) => old.id === i.id) && i.title === params.title.trim()
            )?.id
          go(created ? 'incidents/' + created : 'incidents')
        }
      })}
    >
      <label>
        Incident title
        <input
          name="title"
          required
          minLength={3}
          maxLength={160}
          placeholder="Summarize the issue"
          autoFocus
        />
      </label>
      <label>
        Description
        <textarea
          name="description"
          rows={6}
          maxLength={4000}
          placeholder="Symptoms, impact and observations. Omit passwords and customer details."
        />
      </label>
      <label>
        Severity
        <Select name="severity" label="Severity" options={severities} defaultValue="Medium" />
      </label>
      <Action loading={busy} primary>
        Create incident <ArrowRight size={15} />
      </Action>
    </form>
  )
}

export function Feed({ items }) {
  if (!items.length) return <Empty title="No activity yet" icon={Activity} />
  const now = new Date().toISOString()
  return (
    <div className="ax-feed">
      {items.map((a) => {
        const Tag = a.incidentId ? Link : 'div'
        return (
          <Tag key={a.id} {...(a.incidentId && { to: 'incidents/' + a.incidentId })}>
            <span className="ax-tick" />
            <span>
              <strong>{a.event}</strong>
              <small>
                {a.incidentId && a.incidentId + ' · '}
                {a.actor}
              </small>
            </span>
            <time dateTime={a.at} title={dateTime(a.at)}>
              {ago(a.at, now)}
            </time>
          </Tag>
        )
      })}
    </div>
  )
}
function Trend({ items }) {
  const [span, setSpan] = useState(7)
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  const points = Array.from({ length: span }, (_, index) => {
    const start = new Date(day),
      end = new Date(day)
    start.setDate(start.getDate() - span + index + 1)
    end.setDate(end.getDate() - span + index + 2)
    const count = items.filter(
      (i) => Date.parse(i.createdAt) >= start && Date.parse(i.createdAt) < end
    ).length
    return {
      count,
      label: start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      short: start.toLocaleDateString(undefined, { weekday: 'short' }),
    }
  })
  const ceiling = Math.max(1, ...points.map((p) => p.count))
  return (
    <section className="ax-panel ax-trend">
      <PanelTitle title="Incident intake">
        <Select label="Chart date range" value={span} onChange={(e) => setSpan(Number(e.target.value))}>
          {[7, 14, 30].map((n) => (
            <option key={n} value={n}>
              Last {n} days
            </option>
          ))}
        </Select>
      </PanelTitle>
      <div className="lv-bars">
        {points.map((p, i) => (
          <div
            key={i}
            title={p.label + ' · ' + p.count + ' opened'}
            aria-label={p.label + ' · ' + p.count + ' opened'}
            role="img"
          >
            <div>
              <i style={{ height: (p.count / ceiling) * 83 + '%' }}>
                {p.count > 0 && span <= 14 && <code>{p.count}</code>}
              </i>
            </div>
            <small>
              {span === 7 ? p.short : i % Math.floor(span / 4) === 0 && i < span - 2 ? p.label : ''}
            </small>
          </div>
        ))}
      </div>
    </section>
  )
}
function Table({ items, compact = false }) {
  const { data } = useLive()
  if (!items.length)
    return <Empty title={compact ? 'No active incidents' : 'No incidents found'} icon={Inbox} />
  return (
    <div className={compact ? 'ax-compact' : 'lv-table'}>
      <div className="ax-table-head">
        <span>Incident</span>
        <span>Severity</span>
        <span>Status</span>
        {!compact && (
          <>
            <span>Owner</span>
            <span>Updated</span>
          </>
        )}
      </div>
      <Paged items={items}>
        {(i) => (
          <Link className="ax-table-row" key={i.id} to={'incidents/' + i.id}>
            <span className="ax-cell-title">
              <strong>{i.title}</strong>
              <small>
                <code>{i.id}</code> · {i.source}
              </small>
            </span>
            <Status value={i.severity} plain />
            <span>
              <Status value={i.status} />
            </span>
            {!compact && (
              <>
                <span>{data.members.find((m) => m.id === i.assignee)?.name || 'Unassigned'}</span>
                <time dateTime={i.updatedAt}>{dateTime(i.updatedAt)}</time>
              </>
            )}
          </Link>
        )}
      </Paged>
    </div>
  )
}
export function Dashboard() {
  const { data, write, owner } = useLive()
  const { incidents, audit, connectors, workspace } = data
  const active = incidents.filter((i) => i.status !== 'Resolved')
  const pending = active.filter((i) => i.status === 'Awaiting approval')
  const resolved = incidents.length - active.length
  return (
    <>
      <Head
        title="Operations overview"
        subtitle={
          workspace.name +
          ' · ' +
          new Date().toLocaleDateString(undefined, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })
        }
      >
        <NewButton />
      </Head>
      {!incidents.length && (
        <section className="ax-panel ax-padded lv-welcome">
          <div className="ax-eyebrow">Getting started</div>
          <h2>{write ? 'Bring your first incident into AxiomOps' : 'No incidents in this workspace'}</h2>
          <p>
            {write
              ? 'Create an incident or import real records. Investigate the evidence, review a plan and record the outcome with your team.'
              : 'Incidents will appear here when your team creates or imports them.'}
          </p>
          <div className="ax-actions">
            {write && (
              <Link to="connectors" className="ax-btn">
                <Unplug size={15} /> {owner ? 'Connect a source' : 'View connectors'}
              </Link>
            )}
            {write && (
              <Link to="connectors?import=csv" className="ax-btn">
                <FileInput size={15} />
                Import CSV
              </Link>
            )}
            <Link to="team" className="ax-link">
              <Users size={15} />
              {owner ? 'Add teammates' : 'View team'} <ArrowRight size={14} />
            </Link>
          </div>
        </section>
      )}
      <section className="ax-panel ax-metrics">
        {[
          [
            'Active incidents',
            active.length,
            active.filter((i) => i.severity === 'Critical').length + ' critical',
            'incidents?status=Active',
            CircleAlert,
          ],
          [
            'Pending approvals',
            pending.length,
            active.filter((i) => i.status === 'Approved').length + ' awaiting verification',
            'approvals',
            ShieldCheck,
          ],
          ['Resolved', resolved, 'Recorded outcomes', 'incidents?status=Resolved', CheckCheck],
          ['Connectors', connectors.length, 'Configured sources', 'connectors', Activity],
        ].map(([label, total, note, path, Icon]) => (
          <Link key={path} to={path}>
            <span>
              <Icon size={15} />
              {label}
            </span>
            <strong>{total}</strong>
            <small>{note}</small>
          </Link>
        ))}
      </section>
      {incidents.length > 0 && (
        <div className="ax-grid">
          <Trend items={incidents} />
          <section className="ax-panel ax-dist">
            <PanelTitle title="Active by severity" />
            {severities.map((s) => {
              const n = active.filter((i) => i.severity === s).length
              return (
                <Link key={s} to={'incidents?status=Active&severity=' + s} className={'ax-bar ax-' + tone(s)}>
                  <Status value={s} plain />
                  <span>
                    <i style={{ width: (100 * n) / (active.length || 1) + '%' }} />
                  </span>
                  <code>{n}</code>
                </Link>
              )
            })}
          </section>
        </div>
      )}
      <div className="ax-grid">
        <section className="ax-panel">
          <PanelTitle title="Active incidents" to="incidents?status=Active" />
          <Table items={active.slice(0, 6)} compact />
        </section>
        <section className="ax-panel">
          <PanelTitle title="Recent activity" to="audit" />
          <Feed items={audit.slice(0, 5)} />
        </section>
      </div>
    </>
  )
}
function InvestigationQueue({ items }) {
  const { data } = useLive()
  if (!items.length)
    return (
      <Empty title="No matching investigations" icon={Inbox}>
        <p>Select All statuses to include submitted proposals and resolved incidents.</p>
      </Empty>
    )
  return (
    <Paged items={items} size={10}>
      {(item) => {
        const member = data.members.find((m) => m.id === (item.findings ? item.investigator : item.assignee))
        return (
          <Link to={'incidents/' + item.id} className="lv-investigation" key={item.id}>
            <div className="ax-actions">
              <code>{item.id}</code>
              <Status value={item.severity} plain />
              <Status value={item.status} />
            </div>
            <strong>{item.title}</strong>
            <p>{item.findings?.cause || item.description || 'Open this incident to record the evidence.'}</p>
            <small>
              {[
                item.source,
                item.findings?.model,
                member ? '@' + member.username : null,
                dateTime(item.updatedAt),
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </Link>
        )
      }}
    </Paged>
  )
}
export function Incidents() {
  const { page, data, query } = useLive()
  const review = page === 'approvals',
    investigations = page === 'investigations'
  const title = review ? 'Approvals' : investigations ? 'Investigations' : 'Incidents'
  const choices = review
    ? statuses.slice(1)
    : investigations
      ? ['Needs investigation', 'With findings', ...statuses]
      : ['Active', ...statuses]
  const [search, find] = useState('')
  const [severity, setSeverity] = useState(
    severities.includes(query.get('severity')) ? query.get('severity') : 'All severities'
  )
  const [status, setStatus] = useState(
    choices.includes(query.get('status'))
      ? query.get('status')
      : review
        ? 'Awaiting approval'
        : investigations
          ? 'Needs investigation'
          : 'All statuses'
  )
  const [sort, order] = useState(investigations ? 'Severity' : 'Newest')
  const matchesStatus = (i) => {
    if (status === 'All statuses') return true
    if (status === 'Active') return i.status !== 'Resolved'
    if (status === 'Needs investigation') return ['Open', 'Rejected'].includes(i.status)
    if (status === 'With findings') return !!i.findings
    return i.status === status
  }
  const items = data.incidents
    .filter(
      (i) =>
        (!review || i.status !== 'Open') &&
        (severity === 'All severities' || severity === i.severity) &&
        matchesStatus(i) &&
        fields(i).includes(search.toLowerCase().trim())
    )
    .sort((a, b) =>
      sort === 'Severity'
        ? severities.indexOf(a.severity) - severities.indexOf(b.severity)
        : sort === 'Last updated'
          ? Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
          : Date.parse(b.createdAt) - Date.parse(a.createdAt)
    )
  return (
    <>
      <Head
        title={title}
        subtitle={
          review
            ? 'Review proposed actions. Select Approved to find plans awaiting verification.'
            : investigations
              ? 'Investigate open and rejected incidents. Select With findings to review prior analyses.'
              : 'Track issues across all sources in this workspace.'
        }
      >
        {!review && <NewButton />}
      </Head>
      <section className="ax-panel">
        <div className="ax-filters">
          <SearchBox title={'Search ' + title.toLowerCase()} value={search} onChange={find} />
          <Select
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={['All statuses', ...choices]}
          />
          <Select
            label="Severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            options={['All severities', ...severities]}
          />
          <Select
            label="Sort by"
            value={sort}
            onChange={(e) => order(e.target.value)}
            options={['Newest', 'Last updated', 'Severity']}
          />
        </div>
        {investigations ? (
          <InvestigationQueue key={[search, severity, status, sort].join('|')} items={items} />
        ) : (
          <Table key={[search, severity, status, sort].join('|')} items={items} />
        )}
      </section>
    </>
  )
}
export function Audit() {
  const { data, query } = useLive()
  const [search, find] = useState(query.get('case') || '')
  const [actor, choose] = useState('All actors')
  const [kind, filter] = useState('All events')
  const options = (key) => [...new Set(data.audit.map((a) => a[key]))].sort()
  const needle = search.trim().toLowerCase()
  const items = data.audit.filter(
    (a) =>
      (actor === 'All actors' || a.actor === actor) &&
      (kind === 'All events' || kind === a.event) &&
      (/^inc-\d+$/.test(needle)
        ? a.incidentId?.toLowerCase() === needle
        : [a.actor, a.event, a.id, a.detail, a.incidentId].join(' ').toLowerCase().includes(needle))
  )
  return (
    <>
      <Head title="Audit trail" subtitle="Search and export the 300 most recent workspace events.">
        <button className="ax-btn" disabled={!items.length} onClick={() => download('axiomops-audit', items)}>
          <Download size={15} />
          Export JSON
        </button>
      </Head>
      <section className="ax-panel">
        <div className="ax-filters">
          <SearchBox title="Search audit trail" value={search} onChange={find} />
          <Select
            label="Actor"
            value={actor}
            onChange={(e) => choose(e.target.value)}
            options={['All actors', ...options('actor')]}
          />
          <Select
            label="Event"
            value={kind}
            onChange={(e) => filter(e.target.value)}
            options={['All events', ...options('event')]}
          />
        </div>
        {!items.length && <Empty title="No matching events" icon={History} />}
        <Paged key={[search, actor, kind].join('|')} items={items}>
          {(a) => (
            <div className="ax-audit" key={a.id}>
              <span>
                <time dateTime={a.at} title={a.at}>
                  {dateTime(a.at)}
                </time>
              </span>
              <span>
                <strong>{a.event}</strong>
                <small>{a.detail}</small>
              </span>
              <span>
                {a.actor}
                {a.incidentId && (
                  <small>
                    <Link to={'incidents/' + a.incidentId} className="ax-link">
                      {a.incidentId}
                    </Link>
                  </small>
                )}
              </span>
            </div>
          )}
        </Paged>
      </section>
    </>
  )
}
