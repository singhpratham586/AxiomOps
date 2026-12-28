import React, { useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardCheck,
  NotebookPen,
  PencilLine,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react'
import { Head, Status, Select, Empty, dateTime, Modal } from '../workspace/core.jsx'
import { Action, Link, PanelTitle, submit, useLive } from './ui.jsx'

import Draft from './Draft.jsx'
const titles = {
  assign: 'Change owner',
  note: 'Add evidence',
  propose: 'Propose manually',
  investigate: 'Investigate with AI',
  approve: 'Approve proposal',
  reject: 'Reject proposal',
  resolve: 'Verify resolution',
}
function Pipeline({ item, working }) {
  const { data } = useLive()
  const [pin, setPin] = useState(null)
  const { status, findings, resolution } = item
  const stages = [
    [BellRing, 'Detect', item.source + ' · ' + item.title],
    [
      NotebookPen,
      'Evidence',
      item.description || 'Add evidence to help the investigator understand the incident.',
    ],
    [
      ScanSearch,
      'Investigate',
      working
        ? 'Analyzing the incident and its evidence…'
        : findings?.cause || 'Submit a manual proposal or request an AI investigation.',
    ],
    [
      ShieldCheck,
      'Policy',
      data.workspace.requireSecond
        ? 'A second team member must review the proposal.'
        : 'An owner or operator must approve the plan.',
    ],
    [
      UserCheck,
      'Approve',
      status === 'Rejected'
        ? 'The proposal was rejected. Add evidence or submit a revised plan.'
        : findings?.plan || 'Review the proposed steps before acting.',
    ],
    [
      CheckCircle2,
      'Verify',
      resolution || 'Apply the approved plan, verify the result and record the outcome.',
    ],
  ]
  const active = working
    ? 2
    : status === 'Resolved'
      ? 6
      : status === 'Approved'
        ? 5
        : status === 'Awaiting approval' || status === 'Rejected'
          ? 4
          : item.description
            ? 2
            : 1
  const selected = pin ?? Math.min(active, 5)
  return (
    <section className="ax-panel ax-pipeline" aria-label="Live incident pipeline">
      <div className="pipe-title">
        <h2>Resolution pipeline</h2>
        <span aria-live="polite">{working ? 'Investigating…' : status}</span>
      </div>
      <ol>
        {stages.map(([Icon, label], i) => {
          const state =
            i < active
              ? 'done'
              : i > active
                ? 'pending'
                : !working && status === 'Rejected'
                  ? 'stopped'
                  : 'current'
          return (
            <li key={label} className={'pipe-' + state}>
              <button
                aria-label={label + ' · ' + state}
                aria-pressed={pin === i}
                onClick={() => setPin(pin === i ? null : i)}
              >
                <i>
                  <Icon size={18} />
                </i>
                <span>{label}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <div className="pipe-readout">
        <strong>{stages[selected][1]}</strong>
        <span>{stages[selected][2]}</span>
        {pin !== null && (
          <button className="ax-link" onClick={() => setPin(null)}>
            Follow live
          </button>
        )}
      </div>
    </section>
  )
}
function Decision({ item, mode, close }) {
  const { data, user, act, busy, error, clearError } = useLive()
  const [assignee, setOwner] = useState(item.assignee || '')
  const { id, version, findings } = item
  return (
    <Modal
      toast={error && { error: true, message: error }}
      title={titles[mode]}
      onClose={() => {
        if (!busy) {
          clearError()
          close()
        }
      }}
    >
      <form
        className="ax-form"
        onSubmit={submit(async (params) => {
          if (mode === 'assign') params.assignee = assignee || null
          if (mode === 'investigate') params.consent = true
          const result = await act(
            mode,
            { id, version, ...params },
            {
              assign: 'Owner updated',
              note: 'Evidence saved',
              investigate: 'Investigation complete',
              propose: 'Proposal submitted',
              approve: 'Proposal approved',
              reject: 'Proposal rejected',
              resolve: 'Resolution recorded',
            }[mode]
          )
          if (result) close()
        })}
      >
        <p>
          <code>{id}</code> · {item.title}
        </p>
        {mode === 'assign' && (
          <>
            <label>
              Owner
              <Select label="Owner" value={assignee} onChange={(e) => setOwner(e.target.value)}>
                <option value="">Unassigned</option>
                {data.members
                  .filter((m) => m.role !== 'Viewer')
                  .map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name} (@{m.username})
                    </option>
                  ))}
              </Select>
            </label>
            <div className="ax-actions">
              <button type="button" className="ax-link" onClick={() => setOwner(user.id)}>
                Assign to me
              </button>
              <Action primary>Save</Action>
            </div>
          </>
        )}
        {mode === 'note' && (
          <>
            <label>
              Evidence note
              <textarea
                rows={6}
                name="text"
                required
                maxLength={1000}
                placeholder="Add observations and supporting record IDs. Omit secrets or sensitive personal data."
              />
            </label>
            <p>This note will be appended to the incident description.</p>
            <Action primary>Save evidence</Action>
          </>
        )}
        {mode === 'investigate' && (
          <>
            <p>
              GTE-small on Supabase matches this English-language report to response guides and similar
              resolved incidents in this workspace. It suggests a plan for you to review.
            </p>
            <div className="lv-preview">
              <strong>{item.title}</strong>
              <small>Severity · {item.severity}</small>
              {item.description || 'No description provided.'}
            </div>
            <p className="ax-amber">
              The title, description and severity are sent to the workspace’s AI service. Long reports are
              shortened. Remove secrets and sensitive details first.
            </p>
            <p>Close this window and select Propose manually to avoid sharing data with the model.</p>
            <label className="lv-check">
              <input type="checkbox" required />
              I’m authorized to analyze this incident with AI.
            </label>
            <Action primary loading={busy}>
              {busy ? 'Investigating…' : 'Start investigation'}
            </Action>
          </>
        )}
        {mode === 'propose' && (
          <>
            <label>
              Likely cause
              <textarea
                required
                name="cause"
                rows={3}
                minLength={3}
                maxLength={500}
                placeholder="Explain what the evidence supports."
              />
            </label>
            <label>
              Resolution plan
              <textarea
                required
                name="plan"
                rows={5}
                minLength={3}
                maxLength={1400}
                placeholder="Describe the steps and how to verify the result."
              />
            </label>
            <Action primary>Submit proposal</Action>
          </>
        )}
        {['approve', 'reject', 'resolve'].includes(mode) && (
          <>
            <div>
              <strong>Proposed action</strong>
              <p className="lv-text">{findings?.plan}</p>
            </div>
            {mode === 'resolve' ? (
              <>
                <label>
                  Verified outcome
                  <textarea
                    rows={5}
                    required
                    name="resolution"
                    minLength={5}
                    maxLength={1500}
                    placeholder="What changed? Include the checks and observed result."
                  />
                </label>
                <label className="lv-check">
                  <input type="checkbox" required />I have verified the outcome in the source system.
                </label>
                <Action primary>Mark resolved</Action>
              </>
            ) : (
              <>
                <p>
                  {mode === 'approve'
                    ? 'Approval records your decision. Your team must carry out the plan and verify the outcome.'
                    : 'The incident remains open for investigation and a new proposal.'}
                </p>
                <Action primary={mode === 'approve'} danger={mode === 'reject'}>
                  {mode === 'approve' ? 'Confirm approval' : 'Confirm rejection'}
                </Action>
              </>
            )}
          </>
        )}
      </form>
    </Modal>
  )
}
export default function Case() {
  const { data, user, write, id, pending, clearError } = useLive()
  const [decision, setDecision] = useState(null)
  const item = data.incidents.find((i) => i.id === id)
  if (!item)
    return (
      <Empty title="Incident not found in this workspace" icon={ScanSearch}>
        <Link to="incidents" className="ax-btn">
          View incidents
        </Link>
      </Empty>
    )
  const { status, findings } = item
  const editing = ['Open', 'Rejected'].includes(status)
  const working = pending?.action === 'investigate' && pending.id === id
  const who = (memberId) => data.members.find((m) => m.id === memberId)?.name
  const requiresOther = data.workspace.requireSecond && item.investigator === user.id
  const open = (mode) => {
    clearError()
    setDecision({ mode, item })
  }
  const history = data.audit.filter((a) => a.incidentId === id)
  return (
    <>
      <Link className="ax-link ax-back" to="incidents">
        <ArrowLeft size={14} /> All incidents
      </Link>
      <div className="ax-actions">
        <code>{id}</code>
        <Status value={item.severity} plain />
        <Status value={working ? 'Investigating' : status} />
      </div>
      <Head title={item.title} />
      <Pipeline item={item} working={working} />
      <div className="ax-grid ax-detail">
        <div className="ax-stack">
          {status === 'Resolved' && (
            <section className="ax-panel ax-padded ax-proposal">
              <h2 className="ax-green">Verified resolution</h2>
              <p className="lv-text">{item.resolution}</p>
            </section>
          )}
          <section className="ax-panel">
            <PanelTitle title="Incident evidence">
              {item.url && /^https:\/\//i.test(item.url) && (
                <a href={item.url} className="ax-link" target="_blank" rel="noopener noreferrer">
                  Source <ArrowUpRight size={14} />
                </a>
              )}
            </PanelTitle>
            <div className="ax-padded">
              <p className="lv-text">{item.description || 'No description provided.'}</p>
            </div>
            {editing && write && (
              <div className="ax-inv-action">
                <Action onClick={() => open('note')}>
                  <NotebookPen size={15} />
                  Add evidence
                </Action>
              </div>
            )}
          </section>
          {editing && (
            <section className="ax-panel">
              <PanelTitle title="Investigation" />
              <div className="ax-investigation">
                <span className="ax-invest-icon">
                  <ScanSearch size={21} />
                </span>
                <div>
                  <strong>
                    {working
                      ? 'Investigating…'
                      : status === 'Rejected'
                        ? 'Review the rejected plan'
                        : 'Identify the likely cause'}
                  </strong>
                  <p>
                    {write
                      ? 'Draft a plan on your device, match a response guide with AI or write a proposal. All plans require approval.'
                      : 'An owner or operator can submit an investigation.'}
                  </p>
                </div>
              </div>
              {write && (
                <div className="ax-inv-action ax-decisions">
                  <Action primary onClick={() => open('generate')}>
                    <Sparkles size={15} />
                    Generate with Qwen
                  </Action>
                  <Action onClick={() => open('investigate')} loading={working}>
                    <ScanSearch size={15} />
                    Investigate with AI
                  </Action>
                  <Action onClick={() => open('propose')}>
                    <PencilLine size={15} />
                    Propose manually
                  </Action>
                </div>
              )}
            </section>
          )}
          {findings && (
            <section className="ax-panel ax-proposal">
              <PanelTitle
                title={
                  status === 'Rejected'
                    ? 'Rejected proposal'
                    : status === 'Awaiting approval'
                      ? 'Proposed resolution'
                      : 'Approved plan'
                }
              />
              <div className="ax-proposal-body">
                <p>
                  {findings.model} {who(item.investigator) && ' · ' + who(item.investigator)}
                </p>
                <div>
                  {findings.model === 'GTE-small' && (
                    <p>
                      {findings.guide
                        ? 'Matched guide · ' +
                          findings.guide +
                          ' · ' +
                          findings.similarity +
                          ' cosine similarity'
                        : 'No reliable match'}
                      <br />
                      This score compares the meaning of the report and the guide. Verify the cause
                      independently.
                    </p>
                  )}
                  <h3>{findings.model === 'GTE-small' ? 'Hypothesis' : 'Likely cause'}</h3>
                  <p className="lv-text">{findings.cause}</p>
                </div>
                {findings.related?.length > 0 && (
                  <div>
                    <h3>Similar verified cases</h3>
                    <div className="ax-actions">
                      {findings.related.map((id) => (
                        <Link key={id} className="ax-link" to={'incidents/' + id}>
                          {id} <ArrowUpRight size={14} />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
                {findings.evidence?.length > 0 && (
                  <div>
                    <h3>Supporting observations</h3>
                    <ul className="lv-observations">
                      {findings.evidence.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div>
                  <h3>Resolution plan</h3>
                  <p className="lv-text">{findings.plan}</p>
                </div>
                {status === 'Awaiting approval' && (
                  <>
                    <p>
                      {requiresOther
                        ? 'A different operator or owner must review this proposal.'
                        : write
                          ? 'Check the evidence and plan before deciding. Approval does not modify the source system.'
                          : 'Awaiting an owner or operator’s decision.'}
                    </p>
                    {write && (
                      <div className="ax-decisions">
                        <Action primary disabled={requiresOther} onClick={() => open('approve')}>
                          <Check size={15} />
                          Approve
                        </Action>
                        <Action danger onClick={() => open('reject')}>
                          <X size={15} />
                          Reject
                        </Action>
                      </div>
                    )}
                  </>
                )}
                {status === 'Approved' && (
                  <>
                    <p>
                      Carry out the plan in the source system. Record the result after checking the outcome.
                    </p>
                    {write && (
                      <div>
                        <Action primary onClick={() => open('resolve')}>
                          <ClipboardCheck size={15} />
                          Verify resolution
                        </Action>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          )}
        </div>
        <div className="ax-stack">
          <section className="ax-panel">
            <PanelTitle title="Incident details" />
            <dl className="ax-rows ax-padded">
              <div>
                <dt>Source</dt>
                <dd>{item.source}</dd>
              </div>
              {item.externalId && (
                <div>
                  <dt>Reference</dt>
                  <dd>{item.externalId}</dd>
                </div>
              )}
              <div>
                <dt>Created</dt>
                <dd>{dateTime(item.createdAt)}</dd>
              </div>
              <div>
                <dt>Updated</dt>
                <dd>{dateTime(item.updatedAt)}</dd>
              </div>
              <div>
                <dt>Owner</dt>
                <dd>
                  {who(item.assignee) || 'Unassigned'}
                  {write && status !== 'Resolved' && (
                    <button className="ax-icon" aria-label="Change owner" onClick={() => open('assign')}>
                      <PencilLine size={15} />
                    </button>
                  )}
                </dd>
              </div>
            </dl>
          </section>
          <section className="ax-panel">
            <PanelTitle title="Timeline" to={'audit?case=' + id} link="Audit" />
            <ol className="ax-timeline">
              {history.map((a) => (
                <li key={a.id}>
                  <time dateTime={a.at}>{dateTime(a.at)}</time>
                  <strong>{a.event}</strong>
                  <p>
                    {a.actor} · {a.detail}
                  </p>
                </li>
              ))}
            </ol>
            {!history.length && (
              <div className="ax-padded">
                <p>No recent activity for this incident.</p>
              </div>
            )}
          </section>
        </div>
      </div>
      {decision?.mode === 'generate' ? (
        <Draft item={decision.item} close={() => setDecision(null)} />
      ) : (
        decision && <Decision {...decision} close={() => setDecision(null)} />
      )}
    </>
  )
}
