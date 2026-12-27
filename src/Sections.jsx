import { request } from './transport'
import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowUp,
  Plus,
  Minus,
  ScanSearch,
  ShieldCheck,
  Layers,
  Check,
  AlertCircle,
  Truck,
  CreditCard,
  Factory,
  Database,
  ChevronRight,
  CircleDashed,
} from 'lucide-react'
import Brand from './Brand'
import { useMotion } from './motion/useMotion'
import { systems, LogoMark } from './scene/Network'
import './sections.css'

const phases = [
  {
    title: 'Connect your systems',
    text: 'A paid order can sit unshipped when the warehouse and storefront disagree on stock. Connectors bring both records into one timeline, alongside payments and shipping updates.',
    to: '/app/connectors',
    link: 'Inspect connectors',
  },
  {
    title: 'Investigate the evidence',
    text: 'The investigation engine checks each explanation against the source records. Missing or conflicting evidence stops the workflow before it can propose a change.',
    to: '/app/investigations',
    link: 'View investigations',
  },
  {
    title: 'Approve and verify',
    text: 'A manager reviews the evidence and the proposed action. AxiomOps checks policy again, applies the approved change once, verifies the outcome and logs the result.',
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
  { tenant: 'retail', id: 'INC-1042', name: 'Delayed shipment', icon: Truck },
  { tenant: 'retail', id: 'INC-1040', name: 'Duplicate payment', icon: CreditCard },
  { tenant: 'manufacturing', id: 'INC-2042', name: 'Supplier delay', icon: Factory },
]

function Investigation({ entry }) {
  const { tenant, id } = entry
  const [item, setItem] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [retry, refresh] = useState(0)
  const active = item?.status === 'Investigating'
  const [visible, show] = useState(false)
  const view = useRef(null)
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => show(entries[0].isIntersecting), {
      rootMargin: '240px 0px',
    })
    observer.observe(view.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) return
    const control = new AbortController()
    let timer
    async function read() {
      if (document.hidden) {
        timer = setTimeout(read, 1250)
        return
      }
      try {
        const response = await request('/api/state?tenant=' + tenant, { signal: control.signal })
        if (!response.ok) throw Error('Could not retrieve the incident.')
        const incident = (await response.json()).incidents.find((i) => i.id === id)
        if (!incident) throw Error('Incident unavailable.')
        setItem(incident)
        if (incident.status === 'Investigating') timer = setTimeout(read, 970)
      } catch (e) {
        if (!control.signal.aborted) setError('Could not load the simulation. Check the local server.')
      }
    }
    read()
    return () => {
      control.abort()
      clearTimeout(timer)
    }
  }, [tenant, id, retry, visible])

  async function investigate() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await request('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'investigate', tenant, id }),
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error || 'The case changed. Refresh and try again.')
      setItem(result.incidents.find((i) => i.id === id))
      refresh((n) => n + 1)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const start = item && ['Open', 'Rejected', 'Blocked'].includes(item.status)
  const to = '/app/incidents/' + id + '?tenant=' + tenant
  return (
    <div className="case-detail pop-in" ref={view}>
      <div className="case-header">
        <span>
          <AlertCircle size={16} />
          {id}
        </span>
        <small>{tenant === 'retail' ? 'Retail' : 'Manufacturing'}</small>
        <span className={active ? 'running' : ''}>{item?.status || '…'}</span>
      </div>
      <h3>{item?.title || entry.name}</h3>
      <p>{item?.description}</p>
      {error && (
        <div className="case-error" role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setError('')
              refresh((n) => n + 1)
            }}
          >
            Refresh
          </button>
        </div>
      )}
      {!error && item && (
        <>
          {active || item.evidence.length > 0 ? (
            <div className="case-progress">
              <div role="status">
                {item.step}
                <span>{item.progress}%</span>
              </div>
              <progress value={item.progress} max="100" aria-label="Investigation progress" />
              <ul>
                {item.evidence.map((e) => (
                  <li key={e.id}>
                    <Check size={14} />
                    <b>{e.source}</b>
                    <span>{e.detail}</span>
                  </li>
                ))}
              </ul>
              {item.action && (
                <div className="proposal">
                  <ShieldCheck size={19} />
                  <div>
                    <strong>{item.hypotheses[0]?.title}</strong>
                    <span>{item.action.title}</span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="waiting">
              <span>Records to check</span>
              <div>
                {item.entities
                  .filter((n) => n.id.startsWith('R-'))
                  .map((n) => (
                    <span key={n.id}>
                      <CircleDashed size={13} />
                      {n.label}
                    </span>
                  ))}
              </div>
            </div>
          )}
        </>
      )}
      <div className="case-actions">
        {start && (
          <button
            data-cursor="investigate"
            className="action primary-action"
            disabled={busy}
            onClick={investigate}
          >
            <ScanSearch size={17} />
            {busy ? 'Starting…' : item.status === 'Open' ? 'Start investigation' : 'Run again'}
          </button>
        )}
        <a className="line-link" href={to}>
          {item?.status === 'Awaiting approval' ? 'Review proposal' : 'Open incident'}{' '}
          <ArrowUpRight size={15} />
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
              Choose a simulated incident. Run the investigation here, then open the workspace to review the
              proposed action.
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
              Rule-based demo
            </span>
          </div>
          <Investigation entry={cases[index]} key={index} />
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
          Explore six simulated retail connectors. Switch to the manufacturing workspace to investigate
          supplier records and purchase orders.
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
            <span>Interactive demo · Simulated data</span>
            <a href="#root">
              Back to top <ArrowUp size={15} />
            </a>
          </div>
        </div>
      </footer>
    </>
  )
}
