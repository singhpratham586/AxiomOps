import React, { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleDot,
  GitBranch,
  LockKeyhole,
  Network,
  Pencil,
  Play,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import {
  Empty,
  Head,
  Link,
  Modal,
  PanelHead,
  Select,
  Status,
  currency,
  dateTime,
  useWorkspace,
} from './core.jsx'

export function Connectors() {
  const { data, query, act, busy, toast, permissions } = useWorkspace()
  const [filter, setFilter] = useState('All systems')
  const [toggle, setToggle] = useState(null)
  const [selected, select] = useState(query.get('id'))
  const list = data.connectors.filter((c) => filter === 'All systems' || filter === c.status)
  const chosen = list.find((c) => c.id === selected) || list[0]
  const history = chosen ? data.audit.filter((a) => [a.detail, a.action].join(' ').includes(chosen.name)) : []
  return (
    <>
      <Head
        title="Connectors"
        subtitle="Local simulations of enterprise systems. Sync reads and validates the available source records."
      >
        <Select
          label="Connection state"
          value={filter}
          options={['All systems', 'Connected', 'Offline']}
          onChange={(e) => setFilter(e.target.value)}
        />
      </Head>
      <div className="ax-telemetry">
        <span>
          <strong>{data.telemetry.events}</strong> events in 60s
        </span>
        <span>
          <strong>{data.telemetry.rate}</strong> events/s
        </span>
        <span>
          <strong>{data.telemetry.latency} ms</strong> latency
        </span>
      </div>
      {chosen ? (
        <div className="ax-grid ax-system-grid">
          <section className="ax-panel">
            {list.map((c) => (
              <button
                className="ax-command"
                key={c.id}
                onClick={() => select(c.id)}
                aria-pressed={chosen.id === c.id}
              >
                <span className="ax-square">{c.name.slice(0, 2).toUpperCase()}</span>
                <span>
                  {c.name}
                  <small>{c.type}</small>
                </span>
                <Status value={c.status} plain />
                <ChevronRight size={15} />
              </button>
            ))}
          </section>
          <section className="ax-panel">
            <PanelHead title={chosen.name}>
              <Status value={chosen.status} />
            </PanelHead>
            <dl className="ax-rows ax-padded">
              <div>
                <dt>Adapter</dt>
                <dd>{chosen.type} · Simulated</dd>
              </div>
              <div>
                <dt>Source records</dt>
                <dd>{chosen.records}</dd>
              </div>
              <div>
                <dt>Last successful sync</dt>
                <dd>{dateTime(chosen.syncedAt)}</dd>
              </div>
            </dl>
            <div className="ax-actions ax-padded">
              {permissions.operates && (
                <button
                  disabled={busy || chosen.status !== 'Connected'}
                  className="ax-btn ax-primary"
                  onClick={() => act({ action: 'sync', id: chosen.id }, 'Sync verified for ' + chosen.name)}
                >
                  <RefreshCw size={14} />
                  Sync now
                </button>
              )}
              {permissions.manages && (
                <button disabled={busy} className="ax-btn" onClick={() => setToggle(chosen)}>
                  <Power size={14} />
                  {chosen.status === 'Connected' ? 'Disconnect' : 'Reconnect'}
                </button>
              )}
            </div>
            <PanelHead title="Connector activity" to={'audit?q=' + encodeURIComponent(chosen.name)} />
            {history.length ? (
              history.slice(0, 5).map((a) => (
                <div key={a.id} className="ax-log-row">
                  <strong>{a.action}</strong>
                  <time>{dateTime(a.at)}</time>
                  <small>{a.detail}</small>
                </div>
              ))
            ) : (
              <Empty title="No recent events" />
            )}
          </section>
        </div>
      ) : (
        <Empty title="No matching connectors" />
      )}
      {toggle && (
        <Modal
          title={(toggle.status === 'Connected' ? 'Disconnect ' : 'Reconnect ') + toggle.name + '?'}
          toast={toast}
          onClose={() => setToggle(null)}
        >
          <div className="ax-form">
            <p>
              {toggle.status === 'Connected'
                ? 'Investigations and approvals that need this connector will be blocked until it is restored.'
                : 'This restores access to simulated records. Retry any blocked investigations manually.'}
            </p>
            <button
              className="ax-btn ax-primary"
              disabled={busy || toggle.status !== data.connectors.find((c) => c.id === toggle.id)?.status}
              onClick={async () => {
                if (await act({ action: 'toggle', id: toggle.id }, 'Connection updated')) setToggle(null)
              }}
            >
              Confirm change
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

export function KnowledgeGraph() {
  const { data, query } = useWorkspace()
  const [caseId, setCase] = useState(query.get('case') || data.incidents[0]?.id)
  const [filter, setFilter] = useState('All entities')
  const [selected, select] = useState(null)
  const item = data.incidents.find((i) => i.id === caseId) || data.incidents[0]
  const entities = item?.entities || []
  const legend = [...new Set(entities.map((n) => n.type))]
  const center = entities.find((n) => n.type === 'Incident') || entities[0]
  const visible = entities.filter(
    (n) =>
      n !== center &&
      (filter === 'All entities' ||
        n.type === filter ||
        entities.some((child) => child.type === filter && child.related[0] === n.id))
  )
  const chosen = visible.find((n) => n.id === selected) || center
  const placed = visible.map((node, i) => {
    // Dense cases include 10–13 entity, customer and evidence labels.
    // Distribute them around the perimeter so the inspector remains usable on phones.
    if (visible.length > 8) {
      const half = Math.floor(visible.length / 2)
      if (i === 0 || i === half) return { ...node, x: 50, y: i === 0 ? 9 : 91 }
      const right = i < half
      const fraction = right ? (i - 1) / (half - 2) : (i - half - 1) / (visible.length - half - 2)
      return { ...node, x: right ? 84 : 16, y: right ? 9 + 82 * fraction : 91 - 82 * fraction }
    }
    const angle = (2 * Math.PI * i) / visible.length - Math.PI / 2
    return { ...node, x: 50 + 35 * Math.cos(angle), y: 50 + 37 * Math.sin(angle) }
  })
  if (center) placed.push({ ...center, x: 50, y: 50 })
  const edges = placed.flatMap((n, i) =>
    placed
      .slice(i + 1)
      .filter((m) => n.related.includes(m.id) || m.related.includes(n.id))
      .map((m) => [n, m])
  )
  const neighbors = (n) => entities.filter((m) => m.related.includes(n.id) || n.related.includes(m.id))
  return (
    <>
      <Head title="Knowledge graph" subtitle="Explore the relationships in an incident’s source records." />
      <div className="ax-filters ax-horizontal">
        <Select
          label="Incident"
          value={item?.id}
          onChange={(e) => {
            setCase(e.target.value)
            select(null)
            setFilter('All entities')
          }}
        >
          {data.incidents.map((i) => (
            <option key={i.id} value={i.id}>
              {i.id} · {i.title}
            </option>
          ))}
        </Select>
        <Select
          label="Entity type"
          options={['All entities', ...legend.filter((t) => t !== center?.type)]}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value)
            select(null)
          }}
        />
      </div>
      {chosen ? (
        <div className="ax-grid">
          <section
            className={'ax-panel ax-graph' + (item.status === 'Investigating' ? ' ax-scanning' : '')}
            aria-label="Incident relationships"
          >
            <svg aria-hidden>
              {edges.map(([a, b]) => (
                <line
                  key={a.id + b.id}
                  x1={a.x + '%'}
                  x2={b.x + '%'}
                  y1={a.y + '%'}
                  y2={b.y + '%'}
                  className={a.id === chosen.id || b.id === chosen.id ? 'ax-related' : ''}
                />
              ))}
            </svg>
            {placed.map((n) => (
              <button
                key={n.id}
                style={{ left: n.x + '%', top: n.y + '%' }}
                aria-pressed={n.id === chosen.id}
                onClick={() => select(n.id)}
              >
                <CircleDot size={17} />
                <small>{n.type}</small>
                <strong>{n.label}</strong>
              </button>
            ))}
          </section>
          <section className="ax-panel">
            <PanelHead title={chosen.label}>
              <Network size={16} />
            </PanelHead>
            <div className="ax-padded">
              <span className="ax-eyebrow">{chosen.type}</span>
              {item.evidence
                .filter((e) => e.record === chosen.label || e.id === chosen.id)
                .map((e) => (
                  <p key={e.id}>{e.detail}</p>
                ))}
              <p>
                <Link to={'incidents/' + item.id} className="ax-link">
                  View {item.id}
                  <ArrowUpRight size={14} />
                </Link>
              </p>
            </div>
            <PanelHead title="Related entities" />
            {neighbors(chosen).map((n) => (
              <button
                className="ax-command"
                key={n.id}
                onClick={() => {
                  setFilter('All entities')
                  select(n.id)
                }}
              >
                <span>
                  {n.label}
                  <small>{n.type}</small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
          </section>
        </div>
      ) : (
        <Empty title="No linked records yet" icon={Network} />
      )}
    </>
  )
}

function WorkflowEditor({ original, close }) {
  const { data, busy, toast, act } = useWorkspace()
  const [name, setName] = useState(original.name || '')
  const [category, setCategory] = useState(original.category || data.categories[0])
  const [steps, setSteps] = useState(
    original.steps || data.workflowSteps.filter((v) => v !== 'Check severity')
  )
  const hints = {
    'Check severity': 'Only high and critical incidents',
    'Notify owner': 'Add notification to the audit trail',
  }
  async function save(published) {
    const r = await act(
      { action: 'workflow', id: original.id, version: original.version, name, category, steps, published },
      published ? 'Workflow published' : 'Saved as draft'
    )
    if (r) close(r.createdId)
  }
  return (
    <Modal title={original.name ? 'Edit workflow' : 'Create workflow'} toast={toast} onClose={() => close()}>
      <div className="ax-form">
        <label>
          Name
          <input
            maxLength={120}
            required
            placeholder="Workflow name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Trigger category
          <Select
            label="Category"
            value={category}
            options={data.categories}
            onChange={(e) => setCategory(e.target.value)}
          />
        </label>
        <p>All safety checks stay in order. Choose the optional steps below.</p>
        <div className="ax-steps">
          {data.workflowSteps.map((step) => (
            <label key={step}>
              <input
                type="checkbox"
                disabled={!hints[step]}
                checked={steps.includes(step)}
                onChange={(e) => {
                  setSteps(
                    data.workflowSteps.filter((s) => (s === step ? e.target.checked : steps.includes(s)))
                  )
                }}
              />
              <span>
                {step}
                {hints[step] && <small>{hints[step]}</small>}
              </span>
            </label>
          ))}
        </div>
        {original.published && <p>Saving a draft will disable new runs until you publish it.</p>}
        <div className="ax-actions">
          <button className="ax-btn" disabled={!name.trim() || busy} onClick={() => save(false)}>
            Save draft
          </button>
          <button className="ax-btn ax-primary" disabled={!name.trim() || busy} onClick={() => save(true)}>
            Validate &amp; publish
          </button>
        </div>
      </div>
    </Modal>
  )
}
export function Workflows() {
  const { data, permissions, busy, act, goto, show } = useWorkspace()
  const [selected, select] = useState(data.workflows[0]?.id)
  const [editing, edit] = useState(null)
  const [caseId, pick] = useState('')
  const flow = data.workflows.find((f) => f.id === selected) || data.workflows[0]
  const matches = flow
    ? data.incidents.filter(
        (i) =>
          i.category === flow.category &&
          ['Open', 'Rejected', 'Blocked'].includes(i.status) &&
          (!flow.steps.includes('Check severity') || ['Critical', 'High'].includes(i.severity))
      )
    : []
  const incidentId = matches.find((i) => i.id === caseId)?.id || matches[0]?.id
  return (
    <>
      <Head
        title="Workflows"
        subtitle="Run versioned investigations with mandatory policy checks and human approval."
      >
        {permissions.manages && (
          <button className="ax-btn ax-primary" onClick={() => edit({})}>
            <Plus size={15} />
            New workflow
          </button>
        )}
      </Head>
      {flow && (
        <div className="ax-grid ax-system-grid">
          <section className="ax-panel">
            {data.workflows.map((w) => (
              <button
                className="ax-command"
                aria-pressed={flow.id === w.id}
                key={w.id}
                onClick={() => select(w.id)}
              >
                <GitBranch size={17} />
                <span>
                  {w.name}
                  <small>
                    Version {w.version} · {w.published ? 'Published' : 'Draft'}
                  </small>
                </span>
                <ChevronRight size={14} />
              </button>
            ))}
          </section>
          <section className="ax-panel">
            <PanelHead title={flow.name}>
              {permissions.manages && (
                <button className="ax-btn" onClick={() => edit(flow)}>
                  <Pencil size={13} />
                  Edit
                </button>
              )}
            </PanelHead>
            <div className="ax-padded">
              <Status value={flow.published ? 'Published' : 'Draft'} /> <code>v{flow.version}</code>
              <p>
                Trigger · {flow.category}
                {flow.steps.includes('Check severity') ? ' · High or critical' : ''}
              </p>
              <ol className="ax-flow">
                {flow.steps.map((s, i) => (
                  <li key={s}>
                    <code>{String(i + 1).padStart(2, '0')}</code>
                    {s}
                    {s === 'Request approval' && <LockKeyhole size={14} />}
                  </li>
                ))}
              </ol>
            </div>
            {permissions.operates && flow.published && (
              <div className="ax-form">
                {matches.length ? (
                  <>
                    <label>
                      Eligible incident
                      <Select
                        label="Eligible incident"
                        value={incidentId}
                        onChange={(e) => pick(e.target.value)}
                      >
                        {matches.map((i) => (
                          <option value={i.id} key={i.id}>
                            {i.id} · {i.title}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <button
                      className="ax-btn ax-primary"
                      disabled={busy}
                      onClick={async () => {
                        if (await act({ action: 'run', id: flow.id, incidentId }))
                          goto('incidents/' + incidentId)
                      }}
                    >
                      <Play size={14} />
                      Run workflow
                    </button>
                  </>
                ) : (
                  <>
                    <p>No eligible incidents. Create a matching incident to begin.</p>
                    <button className="ax-btn" onClick={() => show('new')}>
                      <Plus size={15} />
                      New incident
                    </button>
                  </>
                )}
              </div>
            )}
          </section>
        </div>
      )}
      {editing && (
        <WorkflowEditor
          original={editing}
          close={(id) => {
            edit(null)
            if (id) select(id)
          }}
        />
      )}
    </>
  )
}

export function Policies() {
  const { data, permissions, act, busy, toast } = useWorkspace()
  const [limit, setLimit] = useState(String(data.policy.limit))
  const [confirm, setConfirm] = useState(false)
  return (
    <>
      <Head
        title="Policies"
        subtitle="Rules are checked when a proposal is created and again before execution."
      />
      <div className="ax-grid">
        <section className="ax-panel">
          <PanelHead title="Impact limit">
            <ShieldCheck size={17} />
          </PanelHead>
          <form
            className="ax-form"
            onSubmit={(e) => {
              e.preventDefault()
              setConfirm(true)
            }}
          >
            <p>Block actions when the estimated impact exceeds {currency(data.policy.limit)}.</p>
            <label>
              Maximum impact in USD
              <input
                required
                min="0"
                max="100000000"
                type="number"
                disabled={!permissions.manages}
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
              />
            </label>
            {permissions.manages && (
              <button className="ax-btn ax-primary" disabled={Number(limit) === data.policy.limit || busy}>
                Review change
              </button>
            )}
          </form>
        </section>
        <section className="ax-panel">
          <PanelHead title="Required checks">
            <LockKeyhole size={16} />
          </PanelHead>
          <ul className="ax-list">
            {[
              'Source systems online',
              'One supported root cause',
              'Unchanged evidence and proposal',
              'Authorized human approval',
              '30-minute approval window',
              'Execute once and verify',
            ].map((s) => (
              <li key={s}>
                <Check size={15} />
                {s}
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className="ax-panel">
        <PanelHead title="Demo permissions" />
        <div className="ax-log-row">
          <strong>Administrator · Operations Manager</strong>
          <small>Manage policies and deployments, investigate incidents and approve actions.</small>
        </div>
        <div className="ax-log-row">
          <strong>Analyst</strong>
          <small>Create, assign and investigate incidents. Run workflows and sync systems.</small>
        </div>
        <div className="ax-log-row">
          <strong>Approver</strong>
          <small>Approve or reject a proposal, or request further investigation.</small>
        </div>
        <div className="ax-log-row">
          <strong>Auditor · Viewer</strong>
          <small>Read operational data and view audit events.</small>
        </div>
      </section>
      {confirm && (
        <Modal title="Change impact limit?" toast={toast} onClose={() => setConfirm(false)}>
          <div className="ax-form">
            <p>
              The new {currency(Number(limit))} limit will apply to all pending and future proposals in this
              workspace.
            </p>
            <button
              className="ax-btn ax-primary"
              disabled={busy}
              onClick={async () => {
                if (await act({ action: 'policy', limit: Number(limit) }, 'Policy updated')) setConfirm(false)
              }}
            >
              Confirm change
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

function DeployWizard({ close }) {
  const { data, act, goto, busy, toast } = useWorkspace()
  const [name, setName] = useState('')
  const [domain, setDomain] = useState('Retail')
  const [limit, setLimit] = useState('25000')
  const [step, setStep] = useState(0)
  const templates = {
    Retail: 'Orders, inventory, warehouse, payment, shipping and customer records',
    Manufacturing: 'Procurement, suppliers, inventory, purchase orders and production plans',
  }
  const valid =
    name.trim().length > 0 && !data.tenants.some((t) => t.name.toLowerCase() === name.trim().toLowerCase())
  return (
    <Modal title="Deploy a demo workspace" onClose={close} toast={toast}>
      <form
        className="ax-form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (step < 2) return setStep(step + 1)
          const result = await act(
            { action: 'deploy', name: name.trim(), domain, limit: Number(limit) },
            'Demo workspace activated'
          )
          if (result) goto('dashboard', result.tenant)
        }}
      >
        <span className="ax-eyebrow">Step {step + 1} of 3</span>
        {step === 0 ? (
          <>
            <label>
              Workspace name
              <input required value={name} maxLength={70} onChange={(e) => setName(e.target.value)} />
            </label>
            {!valid && name.trim() && <p>This name is already in use.</p>}
            <label>
              Business domain
              <Select
                label="Business domain"
                value={domain}
                options={Object.keys(templates)}
                onChange={(e) => setDomain(e.target.value)}
              />
            </label>
          </>
        ) : step === 1 ? (
          <>
            <strong>Connector template · {domain}</strong>
            <p>{templates[domain]}.</p>
            <label>
              Maximum impact in USD
              <input
                type="number"
                min="0"
                max="100000000"
                required
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
              />
            </label>
            <p>All changes require human approval. Proposals exceeding the limit will be blocked.</p>
          </>
        ) : (
          <>
            <h3>{name}</h3>
            <p>
              {domain} · {currency(Number(limit))} impact limit
            </p>
            <p>
              Activation creates an independent set of demo records, connectors, field mappings and workflows.
              No external accounts are connected.
            </p>
          </>
        )}
        <div className="ax-actions">
          {step > 0 && (
            <button className="ax-btn" type="button" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <button className="ax-btn ax-primary" type="submit" disabled={!valid || busy}>
            {step === 2 ? 'Activate workspace' : 'Continue'}
            <ArrowRight size={15} />
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function Deployments() {
  const { data, tenant, goto, permissions } = useWorkspace()
  const [creating, create] = useState(false)
  return (
    <>
      <Head
        title="Deployments"
        subtitle="Each demo workspace has separate data, workflows and policy settings."
      >
        {permissions.manages && (
          <button className="ax-btn ax-primary" onClick={() => create(true)}>
            <Plus size={15} />
            Deploy workspace
          </button>
        )}
      </Head>
      <section className="ax-panel">
        <PanelHead title="Customer workspaces" />
        {data.tenants.map((t) => (
          <button key={t.id} className="ax-command" onClick={() => goto('dashboard', t.id)}>
            <span className="ax-square">{t.name.slice(0, 2).toUpperCase()}</span>
            <span>
              {t.name}
              <small>{t.domain}</small>
            </span>
            {t.id === tenant && <small>Current workspace</small>}
            <ArrowUpRight size={16} />
          </button>
        ))}
      </section>
      {creating && <DeployWizard close={() => create(false)} />}
    </>
  )
}
