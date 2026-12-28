import React, { useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowUp,
  Plus,
  Minus,
  ShieldCheck,
  Layers,
  Check,
  AlertCircle,
  GitPullRequest,
  Webhook,
  FileSpreadsheet,
  Database,
  ChevronRight,
  RotateCcw,
} from 'lucide-react'
import Brand from './Brand'
import { useMotion } from './motion/useMotion'
import { systems, LogoMark } from './scene/Network'
import './sections.css'

const phases = [
  {
    title: 'Connect your systems',
    text: 'Sync GitHub issues and service status feeds, import a CSV, or send alerts through an authenticated webhook. Assign each incident to a teammate.',
    to: '/app/connectors',
    link: 'Inspect connectors',
  },
  {
    title: 'Investigate the evidence',
    text: 'Add your observations to the incident. When you request an investigation, AI uses the title and description to suggest a cause and a plan for your team to review.',
    to: '/app/investigations',
    link: 'View investigations',
  },
  {
    title: 'Approve and verify',
    text: 'Require a second person to approve the plan. Your team applies the fix, checks the result and records the outcome in AxiomOps. The audit trail keeps each decision.',
    to: '/app/approvals',
    link: 'Review approvals',
  },
]

function Circuit({ level, active }) {
  return (
    <div className={'plate plate-' + level + (active ? ' illuminated' : '')} aria-hidden="true">
      <div className="plate-face">
        <svg className="traces" viewBox="0 0 320 320" fill="none">
          {[0, 90, 180, 270].map((angle) => (
            <g key={angle} transform={'rotate(' + angle + ' 160 160)'}>
              <path
                d="M30 30h20v8M30 30v20h8M67 14h80M155 14h10M173 14h80"
                stroke="currentColor"
                strokeWidth="1"
                opacity=".45"
              />
              <circle cx="17" cy="17" r="3" stroke="currentColor" />
              {[0, 1, 2, 3, 4, 5].map((n) => {
                const x = 115 + n * 18,
                  d = (n - 2.5) * 15.5
                const path =
                  'M ' +
                  (x + d) +
                  ' ' +
                  (Math.abs(n - 2.5) * 8 + 28) +
                  ' V ' +
                  (79 - Math.abs(d) * 0.45) +
                  ' L ' +
                  x +
                  ' ' +
                  (79 + Math.abs(d) * 0.56) +
                  ' V 112'
                return (
                  <g key={n}>
                    <path d={path} stroke="currentColor" opacity=".63" strokeWidth="1" />
                    <circle r="2.6" cx={x + d} cy={Math.abs(n - 2.5) * 8 + 28} fill="currentColor" />
                    {n % 2 === 1 && (
                      <path
                        d={path}
                        className="charge"
                        stroke="currentColor"
                        pathLength="100"
                        style={{ animationDelay: -(n + angle / 90) * 0.31 + 's' }}
                      />
                    )}
                  </g>
                )
              })}
              <path
                d="M26 80L80 80L112 112 M80 80V57"
                stroke="currentColor"
                strokeWidth="1.1"
                opacity=".43"
              />
            </g>
          ))}
        </svg>
        <div className="chip">{level === 0 ? <Database /> : level === 1 ? <Brand /> : <ShieldCheck />}</div>
      </div>
    </div>
  )
}

function Architecture() {
  const [selected, choose] = useState(0)
  const rack = useRef(null)
  const { reduced, lowPower } = useMotion()
  function track(event) {
    if (reduced || lowPower || event.pointerType !== 'mouse') return
    const b = event.currentTarget.getBoundingClientRect()
    rack.current.style.setProperty('--spin', (event.clientX - b.left - b.width * 0.5) * 0.048 + 'deg')
    rack.current.style.setProperty('--pitch', (b.height * 0.5 + b.top - event.clientY) * 0.018 + 'deg')
  }
  function reset() {
    rack.current.style.removeProperty('--spin')
    rack.current.style.removeProperty('--pitch')
  }
  return (
    <section className="land-frame arch chapter" id="how-it-works" data-reveal="">
      <div className="arch-visual" data-appear="" onPointerMove={track} onPointerLeave={reset}>
        <div className="perspective-grid" />
        <div className="rack-axis" ref={rack}>
          {phases.map((phase, idx) => (
            <Circuit key={idx} level={idx} active={idx === selected} />
          ))}
          {[0, 1, 2, 3].map((n) => (
            <i
              className="conduit"
              key={n}
              style={{
                '--left': (n % 2 ? 91 : 9) + '%',
                '--back': (n < 2 ? 9 : 91) + '%',
                '--shift': n * -0.62 + 's',
              }}
            />
          ))}
        </div>
        <span className="assembly-caption">
          <Layers size={15} />
          System architecture <em>/</em> 0{selected + 1}
        </span>
      </div>
      <div className="arch-copy">
        <div className="micro" data-appear="">
          How it works
        </div>
        <h2 data-appear="">
          From signal
          <br />
          to resolution<span>.</span>
        </h2>
        <div className="phase-list" data-appear="">
          {phases.map(({ title, text, to, link }, i) => (
            <div key={title} className={'phase ' + (i === selected ? 'open' : '')}>
              <h3>
                <button
                  aria-expanded={selected === i}
                  aria-controls={'layer-' + i}
                  aria-disabled={selected === i}
                  onClick={() => choose(i)}
                >
                  <span>0{i + 1}</span>
                  {title}
                  {selected === i ? <Minus /> : <Plus />}
                </button>
              </h3>
              <div className="phase-body" id={'layer-' + i} inert={selected !== i}>
                <div>
                  <p>{text}</p>
                  <a href={to}>
                    {link} <ArrowUpRight size={15} />
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

const cases = [
  {
    name: 'Failed release',
    icon: GitPullRequest,
    source: 'GitHub issue',
    title: 'Sign-in broke after a release',
    description: 'The new version sends users back to the sign-in page after they enter a valid password.',
    evidence: [
      ['Issue report', 'The loop started after the latest release.'],
      ['Team note', 'Only the new build drops the session cookie.'],
    ],
    plan: 'Compare cookie settings across builds. If the regression is confirmed, roll back the release.',
    outcome:
      'After a reviewer approved the rollback, the team restored the old build and confirmed that sessions survived a refresh.',
  },
  {
    name: 'API timeouts',
    icon: Webhook,
    source: 'Webhook alert',
    title: 'Checkout requests are timing out',
    description: 'A monitor flagged a spike in timeouts. Customers can still browse the catalog.',
    evidence: [
      ['Alert payload', 'Only checkout calls exceed ten seconds.'],
      ['Team note', 'The checkout worker pool has no idle slots.'],
    ],
    plan: 'Check for stalled workers. Drain and restart affected instances one at a time, watching the queue.',
    outcome:
      'The on-call engineer restarted two stalled workers after approval and verified that test orders completed within the normal time.',
  },
  {
    name: 'Missing stock',
    icon: FileSpreadsheet,
    source: 'CSV import',
    title: 'New arrivals are missing from stock',
    description: 'An inventory exception report lists three products with deliveries but no available units.',
    evidence: [
      ['Report row', 'All three deliveries came from one supplier.'],
      ['Team note', 'The latest file changed the quantity column name.'],
    ],
    plan: 'Update the column mapping. Preview the corrected quantities and check for duplicate deliveries before importing.',
    outcome:
      'A second operator reviewed the corrected file. The team reran the import and matched all three counts to the delivery receipts.',
  },
]

function Walkthrough({ entry }) {
  const [step, setStep] = useState(0)
  const stage = ['Evidence', 'Proposed plan', 'Outcome'][step]
  return (
    <div className="case-detail pop-in">
      <div className="case-header">
        <span>
          <AlertCircle size={16} /> EXAMPLE
        </span>
        <small>{entry.source}</small>
        <span className="running">{stage}</span>
      </div>
      <h3>{entry.title}</h3>
      <p>{entry.description}</p>
      <div className="case-progress" aria-live="polite" aria-atomic="true">
        <div>
          Walkthrough
          <span>0{step + 1} / 03</span>
        </div>
        <progress value={step + 1} max="3" aria-label="Walkthrough progress" />
        {step === 0 ? (
          <ul>
            {entry.evidence.map(([label, detail]) => (
              <li key={label}>
                <Check size={14} />
                <b>{label}</b>
                <span>{detail}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="proposal pop-in" key={step}>
            <ShieldCheck size={19} />
            <div>
              <strong>{step === 1 ? 'For human review' : 'Verification note'}</strong>
              <span>{step === 1 ? entry.plan : entry.outcome}</span>
            </div>
          </div>
        )}
      </div>
      <div className="case-actions">
        <button
          data-cursor="investigate"
          className="action primary-action"
          onClick={() => setStep((step + 1) % 3)}
        >
          {['See proposed plan', 'See outcome', 'Start over'][step]}
          {step === 2 ? <RotateCcw size={16} /> : <ArrowRight size={16} />}
        </button>
        <a className="line-link" href="/app/incidents">
          Open incidents <ArrowUpRight size={15} />
        </a>
      </div>
    </div>
  )
}

function Cases() {
  const [index, choose] = useState(0)
  return (
    <section className="use-section" id="use-cases" data-reveal="">
      <div className="land-frame chapter">
        <div className="micro" data-appear="">
          Use cases
        </div>
        <h2 data-appear="">
          Follow the evidence<span>.</span>
        </h2>
        <div className="case-layout" data-appear="">
          <div className="case-options">
            <p>
              Choose an example. Trace the clues behind a proposed fix and see how a team verifies the result.
            </p>
            <div className="case-picker">
              {cases.map(({ name, icon: Icon }, i) => (
                <button key={name} aria-pressed={index === i} onClick={() => choose(i)}>
                  <Icon />
                  {name}
                  <ChevronRight />
                </button>
              ))}
            </div>
            <span className="case-note">
              <i className="live-light" />
              Illustrative cases
            </span>
          </div>
          <Walkthrough entry={cases[index]} key={index} />
        </div>
      </div>
    </section>
  )
}

function Integrations() {
  const [open, toggle] = useState(null)
  return (
    <section className="land-frame chapter integrations" id="integrations" data-reveal="">
      <div>
        <div className="micro" data-appear="">
          Integrations
        </div>
        <h2 data-appear="">
          One view of
          <br />
          your systems<span>.</span>
        </h2>
        <p data-appear="">
          Choose a source to see what it brings into your incident queue. Sync issues and status feeds on
          demand, or receive alerts as they happen.
        </p>
        <a data-appear="" className="line-link" href="/app/connectors">
          Open connector hub <ArrowUpRight size={16} />
        </a>
      </div>
      <div className="connectors-list" data-appear="">
        {systems.map((s) => (
          <div key={s.id}>
            <button
              aria-expanded={open === s.id}
              aria-controls={'system-' + s.id}
              onClick={() => toggle(open === s.id ? null : s.id)}
            >
              <span className="connector-art">
                <LogoMark system={s} />
              </span>
              {s.name}
              <span>{s.label}</span>
              {open === s.id ? <Minus /> : <Plus />}
            </button>
            <p className="connector-detail pop-in" hidden={open !== s.id} id={'system-' + s.id}>
              {s.info}
            </p>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function Sections() {
  return (
    <>
      <Architecture />
      <Cases />
      <Integrations />
      <footer className="landing-footer">
        <div className="land-frame">
          <div className="footer-call">
            <h2>
              Explore AxiomOps<span>.</span>
            </h2>
            <a className="action primary-action" data-magnetic="" href="/app/dashboard">
              <span data-magnetic-content="">
                Launch platform <ArrowUpRight size={18} />
              </span>
            </a>
          </div>
          <div className="end-links">
            <a href="/" aria-label="AxiomOps home">
              <Brand />
            </a>
            <span>Enterprise AI Operations</span>
            <a href="#root">
              Back to top <ArrowUp size={15} />
            </a>
          </div>
        </div>
      </footer>
    </>
  )
}
