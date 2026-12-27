import React, { useState } from 'react'
import { BellRing, Database, ScanSearch, ShieldCheck, UserCheck, CircleCheck } from 'lucide-react'
import './pipeline.css'

function stages(item) {
  const { evidence, status, action, hypotheses, step } = item
  const solved = status === 'Resolved',
    review = status === 'Awaiting approval'
  const blocked = status === 'Blocked',
    rejected = status === 'Rejected',
    open = status === 'Open'
  const failedAt = blocked
    ? step.toLowerCase().includes('conflict') || step.toLowerCase().includes('insufficient')
      ? 2
      : 1
    : review && !action?.allowed
      ? 3
      : rejected
        ? 4
        : -1
  const current =
    failedAt >= 0
      ? failedAt
      : solved
        ? 6
        : review
          ? 4
          : open
            ? 1
            : step === 'Checking policy'
              ? 3
              : step === 'Correlating evidence'
                ? 2
                : 1
  const description = [
    [BellRing, 'Detect', item.id + ' · ' + item.category + ' · ' + item.severity],
    [
      Database,
      'Retrieve',
      evidence.length
        ? evidence.length + ' source records · ' + [...new Set(evidence.map((e) => e.source))].join(', ')
        : 'Start an investigation to read the connected source records.',
    ],
    [
      ScanSearch,
      'Correlate',
      hypotheses.length
        ? hypotheses.map((h) => h.title + ' (' + h.score + '% rule match)').join(' · ')
        : 'Compare possible causes against the retrieved evidence.',
    ],
    [
      ShieldCheck,
      'Policy',
      action?.policy || 'Validate evidence, the proposed operation and the impact threshold.',
    ],
    [
      UserCheck,
      'Approve',
      rejected
        ? 'An operator rejected the proposed change.'
        : solved
          ? 'An authorized operator approved the proposal.'
          : action?.title || 'A person must review the exact proposed change before execution.',
    ],
    [
      CircleCheck,
      'Verify',
      solved
        ? 'The simulated write was read back and verified. See the audit trail for the record.'
        : 'Read the target back and check the approved outcome before marking this incident resolved.',
    ],
  ]
  return description.map(([Icon, label, detail], i) => ({
    Icon,
    label,
    detail: failedAt === i && blocked ? step : detail,
    state:
      failedAt === i
        ? 'stopped'
        : i < current
          ? 'done'
          : i === current
            ? open
              ? 'ready'
              : 'current'
            : 'pending',
  }))
}
export default function Pipeline({ item }) {
  const [pinned, pin] = useState(null)
  const steps = stages(item)
  const active = steps.findIndex((s) => !['done', 'pending'].includes(s.state))
  const show = pinned ?? (active === -1 ? 5 : active)
  return (
    <section className="ax-panel ax-pipeline" aria-label="Live incident pipeline">
      <div className="pipe-title">
        <h2>Resolution pipeline</h2>
        <span>{item.step}</span>
      </div>
      <ol>
        {steps.map(({ Icon, label, state }, i) => (
          <li key={label} className={'pipe-' + state}>
            <button
              type="button"
              aria-pressed={pinned === i}
              aria-label={label + ' · ' + state}
              onClick={() => pin(pinned === i ? null : i)}
            >
              <i>
                <Icon size={18} strokeWidth={1.7} />
              </i>
              <span>{label}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="pipe-readout">
        <strong>{steps[show].label}</strong>
        <span>{steps[show].detail}</span>
        {pinned !== null && (
          <button className="ax-link" onClick={() => pin(null)}>
            Follow live
          </button>
        )}
      </div>
    </section>
  )
}
