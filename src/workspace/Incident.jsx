import React, { useState } from 'react'
import Pipeline from './Pipeline'
import {
  ArrowLeft,
  Check,
  CircleAlert,
  FileSearch,
  Pencil,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  X,
} from 'lucide-react'
import {
  Empty,
  Head,
  IconButton,
  Link,
  Modal,
  PanelHead,
  Status,
  currency,
  dateTime,
  useWorkspace,
} from './core.jsx'

const decisions = {
  approve: [
    'Approve & execute',
    'The simulated target system will be updated and the resulting record checked. This action cannot be undone in the demo.',
  ],
  reject: [
    'Reject proposal',
    'The proposed change will be rejected. The incident can be investigated again.',
  ],
  request: [
    'Request investigation',
    'The incident will reopen for further investigation. This cancels the current proposal.',
  ],
}
function Decision({ incident, decision, close }) {
  const { data, busy, act, toast } = useWorkspace()
  const [label, text] = decisions[decision.action]
  const changed =
    incident.action?.proposalId !== decision.proposalId || incident.status !== 'Awaiting approval'
  return (
    <Modal title={label} onClose={close} toast={toast}>
      <div className="ax-form">
        <strong>
          {incident.id} · {decision.title}
        </strong>
        <p>{text}</p>
        <small>
          {data.user.name} · {data.user.role}
        </small>
        {changed && (
          <div className="ax-alert ax-red">This proposal has changed. Close and review the incident.</div>
        )}
        <div className="ax-actions">
          <button type="button" className="ax-btn" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className={'ax-btn ' + (decision.action === 'reject' ? 'ax-danger' : 'ax-primary')}
            disabled={busy || changed}
            onClick={async () => {
              const result = await act({
                action: decision.action,
                id: incident.id,
                proposalId: decision.proposalId,
              })
              if (result) close()
            }}
          >
            {label}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Proposal({ incident }) {
  const { data, permissions } = useWorkspace()
  const [decision, setDecision] = useState(null)
  const { action, status } = incident
  if (!action) return null
  const choose = (value) => setDecision({ action: value, proposalId: action.proposalId, title: action.title })
  const expired = Date.parse(action.expiresAt) <= Date.parse(data.now)
  return (
    <section className="ax-panel ax-proposal">
      <PanelHead title={status === 'Resolved' ? 'Verified resolution' : 'Proposed resolution'}>
        <ShieldCheck size={18} className={action.allowed ? 'ax-green' : 'ax-amber'} />
      </PanelHead>
      <div className="ax-proposal-body">
        <h3>{action.title}</h3>
        <dl className="ax-rows">
          <div>
            <dt>Target system</dt>
            <dd>{action.system}</dd>
          </div>
          <div>
            <dt>Risk</dt>
            <dd>{action.risk}</dd>
          </div>
          {status === 'Awaiting approval' && (
            <div>
              <dt>{expired ? 'Expired' : 'Expires'}</dt>
              <dd>{dateTime(action.expiresAt)}</dd>
            </div>
          )}
        </dl>
        <p className={action.allowed ? 'ax-green' : 'ax-amber'}>{action.policy}</p>
        {status === 'Awaiting approval' && (
          <>
            {permissions.decides ? (
              <div className="ax-decisions">
                <button
                  className="ax-btn ax-primary"
                  disabled={!action.allowed || expired}
                  onClick={() => choose('approve')}
                >
                  <Check size={15} />
                  Approve &amp; execute
                </button>
                <button className="ax-btn" onClick={() => choose('request')}>
                  <RefreshCw size={14} />
                  Request investigation
                </button>
                <button className="ax-btn ax-danger" onClick={() => choose('reject')}>
                  <X size={14} />
                  Reject
                </button>
              </div>
            ) : (
              <p>Only an Approver, Operations Manager or Administrator can decide on this proposal.</p>
            )}
          </>
        )}
      </div>
      {decision && <Decision incident={incident} decision={decision} close={() => setDecision(null)} />}
    </section>
  )
}

function Summary({ item }) {
  const { data, act, busy, permissions } = useWorkspace()
  const [editing, edit] = useState(false)
  const [owner, setOwner] = useState(item.assignee || '')
  return (
    <section className="ax-panel">
      <PanelHead title="Incident details" />
      <dl className="ax-rows ax-padded">
        <div>
          <dt>Category</dt>
          <dd>{item.category}</dd>
        </div>
        <div>
          <dt>Impact</dt>
          <dd>{currency(item.impact)}</dd>
        </div>
        <div>
          <dt>Detected</dt>
          <dd>{dateTime(item.createdAt)}</dd>
        </div>
        <div>
          <dt>Owner</dt>
          <dd>
            {item.assignee || 'Unassigned'}{' '}
            {permissions.operates && !editing && (
              <IconButton
                icon={Pencil}
                title="Change owner"
                onClick={() => {
                  setOwner(item.assignee || '')
                  edit(true)
                }}
              />
            )}
          </dd>
        </div>
      </dl>
      {editing && (
        <form
          className="ax-form ax-assign"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await act({ action: 'assign', id: item.id, assignee: owner.trim() }, 'Owner updated'))
              edit(false)
          }}
        >
          <label>
            Assign to
            <input
              required
              type="text"
              maxLength={50}
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
            />
          </label>
          <div className="ax-actions">
            <button className="ax-link" type="button" onClick={() => setOwner(data.user.name)}>
              Assign to me
            </button>
            <button className="ax-btn" type="button" onClick={() => edit(false)}>
              Cancel
            </button>
            <button className="ax-btn ax-primary" disabled={busy || !owner.trim()}>
              Save
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
function Timeline({ item }) {
  return (
    <section className="ax-panel">
      <PanelHead title="Timeline" to={'audit?case=' + item.id} link="Audit" />
      <ol className="ax-timeline">
        {[...item.timeline]
          .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
          .map((event, index) => (
            <li key={event.at + event.label + index}>
              <time title={dateTime(event.at)}>{dateTime(event.at)}</time>
              <strong>{event.label}</strong>
              <p>{event.detail}</p>
            </li>
          ))}
      </ol>
    </section>
  )
}
function Investigation({ item }) {
  const { permissions, busy, act } = useWorkspace()
  const canStart = ['Open', 'Blocked', 'Rejected'].includes(item.status)
  const active = item.status === 'Investigating'
  return (
    <section className="ax-panel">
      <PanelHead title="Investigation">
        <span className="ax-eyebrow">Rules · Demo</span>
      </PanelHead>
      <div className="ax-investigation">
        <div className={'ax-invest-icon ' + (active ? 'ax-working' : '')}>
          <ScanSearch size={22} />
        </div>
        <div>
          <strong aria-live="polite">
            {item.step || (canStart ? 'Ready to investigate' : 'Investigation complete')}
          </strong>
          {item.action && item.hypotheses[0] && (
            <p>
              Supported cause · {item.hypotheses[0].title} · {item.hypotheses[0].evidence.length} source
              records
            </p>
          )}
          {canStart && (
            <p>
              {permissions.operates
                ? 'Check connected records, compare possible causes and evaluate a proposed action against policy.'
                : 'An analyst, manager or administrator can launch this investigation.'}
            </p>
          )}
          {active && (
            <div className="ax-progress">
              <progress max="100" aria-label="Investigation progress" value={item.progress} />
              <code>{item.progress}%</code>
            </div>
          )}
        </div>
      </div>
      {permissions.operates && canStart && (
        <div className="ax-inv-action">
          <button
            className="ax-btn ax-primary"
            disabled={busy}
            onClick={() => act({ action: 'investigate', id: item.id })}
          >
            <ScanSearch size={16} />
            {item.status === 'Open' ? 'Start investigation' : 'Run investigation again'}
          </button>
        </div>
      )}
    </section>
  )
}
function Evidence({ item }) {
  const [selected, select] = useState(null)
  function focus(id) {
    select(id)
    document.getElementById('record-' + id)?.focus()
  }
  function refs(label, ids) {
    return ids?.length ? (
      <div className="ax-refs">
        {label}
        {ids.map((id) => (
          <button key={id} onClick={() => focus(id)}>
            <code>{id}</code>
          </button>
        ))}
      </div>
    ) : null
  }
  return (
    <>
      {item.hypotheses.length > 0 && (
        <section className="ax-panel ax-hypotheses">
          <PanelHead title="Ranked causes" />
          <p>Scores show the share of rule checks that passed. They do not measure probability.</p>
          {item.hypotheses.map((h) => (
            <div key={h.title}>
              <div className="ax-flex">
                <strong>{h.title}</strong>
                <code className={h.score === 100 ? 'ax-green' : ''}>{h.score}%</code>
              </div>
              <progress value={h.score} max="100" aria-label={h.title} />
              {refs('Supports', h.evidence)}
              {refs('Contradicts', h.contrary)}
              {!!h.missing?.length && <small>Missing fields · {h.missing.join(', ')}</small>}
            </div>
          ))}
        </section>
      )}
      <section className="ax-panel">
        <PanelHead
          title={'Source evidence · ' + item.evidence.length}
          to={'knowledge-graph?case=' + item.id}
          link="View graph"
        />
        {item.evidence.length === 0 ? (
          <Empty title="No evidence retrieved yet" icon={FileSearch} />
        ) : (
          item.evidence.map((e) => (
            <div
              key={e.id}
              className={'ax-evidence' + (selected === e.id ? ' ax-selected' : '')}
              tabIndex={-1}
              id={'record-' + e.id}
            >
              <span>
                <strong>{e.source}</strong> <code>{e.record}</code>
              </span>
              <code>{e.id}</code>
              <p>{e.detail}</p>
            </div>
          ))
        )}
      </section>
    </>
  )
}
export function Incident() {
  const { id, data } = useWorkspace()
  const item = data.incidents.find((i) => i.id === id)
  if (!item)
    return (
      <Empty title="This incident is unavailable in this workspace" icon={CircleAlert}>
        <Link to="incidents" className="ax-btn">
          See incidents
        </Link>
      </Empty>
    )
  return (
    <>
      <Link className="ax-link ax-back" to="incidents">
        <ArrowLeft size={14} />
        All incidents
      </Link>
      <div className="ax-actions">
        <code>{item.id}</code>
        <Status value={item.severity} plain />
        <Status value={item.status} />
      </div>
      <Head title={item.title} subtitle={item.description} />
      <div className="ax-grid ax-detail">
        <Pipeline item={item} />
        <div className="ax-stack">
          <Investigation item={item} />
          <Proposal incident={item} />
          <Evidence item={item} />
        </div>
        <div className="ax-stack">
          <Summary item={item} />
          <Timeline item={item} />
        </div>
      </div>
    </>
  )
}
