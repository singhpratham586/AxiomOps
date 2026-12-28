import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  X,
  Orbit,
  Pause,
  Play,
  Settings2,
  MousePointer2,
  FileSpreadsheet,
  Webhook,
  Rotate3d,
} from 'lucide-react'
import github from 'simple-icons/icons/github.svg?raw'
import cloudflare from 'simple-icons/icons/cloudflare.svg?raw'
import vercel from 'simple-icons/icons/vercel.svg?raw'
import openai from 'simple-icons/icons/openai.svg?raw'
import ParticleCore from './ParticleCore'
import { useMotion } from '../motion/useMotion'
import './scene.css'

export const systems = [
  {
    id: 'github',
    name: 'GitHub',
    mark: github,
    x: 158,
    y: 164,
    label: 'Issues & status',
    size: 50,
    info: 'Sync open issues from a repository, or follow GitHub’s own service incidents. Private repositories require a read token.',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    mark: cloudflare,
    x: 543,
    y: 98,
    label: 'Service status',
    size: 59,
    info: 'Sync unresolved incidents from Cloudflare’s public status feed to investigate disruptions affecting your traffic.',
  },
  {
    id: 'webhook',
    name: 'Webhook',
    Icon: Webhook,
    x: 712,
    y: 320,
    label: 'Inbound alerts',
    size: 51,
    info: 'Send JSON alerts from your monitoring tools to a workspace endpoint. Each webhook has its own bearer token.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    mark: openai,
    x: 590,
    y: 568,
    label: 'Service status',
    size: 50,
    info: 'Sync unresolved incidents from OpenAI’s public status page to check for service disruptions affecting your applications.',
  },
  {
    id: 'csv',
    name: 'CSV',
    Icon: FileSpreadsheet,
    x: 245,
    y: 611,
    label: 'File import',
    size: 47,
    info: 'Import incident titles, descriptions, severities and external IDs from a CSV file. Only the title column is required.',
  },
  {
    id: 'vercel',
    name: 'Vercel',
    mark: vercel,
    x: 89,
    y: 401,
    label: 'Service status',
    size: 48,
    info: 'Sync unresolved incidents from Vercel’s public status feed to check for problems with deployments or hosting.',
  },
]

export function LogoMark({ system }) {
  const { Icon, size, mark } = system
  const props = { className: 'node-logo', style: { width: size + '%' }, 'aria-hidden': true }
  if (Icon)
    return (
      <span {...props}>
        <Icon size="100%" strokeWidth={1.8} />
      </span>
    )
  // Only bundled SVG artwork from Simple Icons reaches this branch.
  return <span {...props} dangerouslySetInnerHTML={{ __html: mark }} />
}

const arcs = [
  ['M158 164C282 26 770 457 590 568C428 671 4 301 158 164', 12, 4],
  ['M543 98C731 188 422 723 245 611C103 510 377 10 543 98', 15, 6],
  ['M89 401C33 256 679 154 712 320C765 474 123 568 89 401', 16, 12],
]
const flows = [
  'M158 164Q245 156 305 259',
  'M543 98Q575 192 491 267',
  'M712 320Q651 397 555 372',
  'M590 568Q509 562 485 488',
  'M245 611Q180 518 292 458',
  'M89 401Q174 412 231 344',
]
function OrbitLines({ hovered }) {
  return (
    <svg className="orbit-lines" viewBox="0 0 800 720" fill="none" aria-hidden="true">
      <ellipse cx="400" cy="360" rx="313" ry="313" stroke="#eaf0ff" opacity=".16" strokeDasharray="1 6" />
      {arcs.map(([d, seconds, offset], i) => (
        <g
          key={i}
          style={{ '--path': 'path("' + d + '")', '--duration': seconds + 's', '--start': -offset + 's' }}
        >
          <path d={d} stroke="#e4edf9" opacity=".23" strokeWidth=".85" />
          <circle r="1.8" className="tracer" />
          <circle r="2.4" className="tracer back" />
        </g>
      ))}
      {flows.map((d, i) => {
        const id = systems[i].id,
          active = hovered === id
        return (
          <g
            key={id}
            className={active ? 'beam beam-hot' : 'beam'}
            style={{
              '--duration': 2.1 + 0.18 * i + 's',
              '--start': -(i * 0.65) + 's',
              '--path': 'path("' + d + '")',
            }}
          >
            <path
              d={d}
              stroke="currentColor"
              opacity={active ? 0.92 : 0.58}
              strokeWidth={active ? 1.4 : 0.85}
              strokeDasharray={active ? '' : '2 4'}
            />
            <path
              d={d}
              className="stream-tail"
              pathLength="100"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeDasharray="9 91"
            />
            <circle r={active ? 3 : 2.2} className="tracer data-runner" />
          </g>
        )
      })}
    </svg>
  )
}
function CoreControls() {
  const [open, setOpen] = useState(false)
  const menu = useRef(null),
    trigger = useRef(null)
  const { toggle, paused, cursorAvailable, cursorEnabled, toggleCursor, prefersReduced } = useMotion()
  useEffect(() => {
    function close(e) {
      if (e.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
      if (e.type === 'pointerdown' && !menu.current?.contains(e.target)) setOpen(false)
    }
    if (open) {
      window.addEventListener('pointerdown', close)
      window.addEventListener('keydown', close)
    }
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div className="scene-controls" ref={menu}>
      <span className="drag-message">
        <Rotate3d size={16} strokeWidth={1.5} />
        Drag to rotate
      </span>
      {!prefersReduced && (
        <button
          title={paused ? 'Play animations' : 'Pause animations'}
          aria-label={paused ? 'Play animations' : 'Pause animations'}
          onClick={toggle}
        >
          {paused ? <Play size={13} fill="currentColor" /> : <Pause size={13} fill="currentColor" />}
        </button>
      )}
      <button
        title="Motion and cursor settings"
        aria-label="Motion and cursor settings"
        aria-expanded={open}
        ref={trigger}
        onClick={() => setOpen(!open)}
      >
        <Settings2 size={16} strokeWidth={1.7} />
      </button>
      {open && (
        <div className="scene-settings pop-in" data-cursor="native">
          <h3>Display preferences</h3>
          <button
            role="switch"
            aria-checked={!paused && !prefersReduced}
            disabled={prefersReduced}
            onClick={toggle}
          >
            <Orbit size={16} />
            Motion
            <span />
          </button>
          <button
            role="switch"
            aria-checked={cursorEnabled && cursorAvailable}
            disabled={!cursorAvailable}
            onClick={toggleCursor}
          >
            <MousePointer2 size={16} />
            Custom cursor
            <span />
          </button>
          {prefersReduced ? (
            <small>Reduced motion is on in your device settings.</small>
          ) : !cursorAvailable ? (
            <small>The custom cursor requires motion and a compatible mouse.</small>
          ) : null}
        </div>
      )}
    </div>
  )
}

export default function Network() {
  const stage = useRef(null),
    aim = useRef({ x: -4, y: 0, rx: 0, ry: 0 }),
    drag = useRef(null)
  const buttons = useRef({}),
    [selection, select] = useState(null),
    [hover, setHover] = useState(null)
  const { reduced } = useMotion()
  function move(e) {
    if (!reduced && e.pointerType === 'mouse') {
      const box = stage.current.getBoundingClientRect()
      aim.current.x = ((e.clientX - box.x) / box.width - 0.5) * 3.3
      aim.current.y = (0.5 - (e.clientY - box.y) / box.height) * 3
    }
    if (!drag.current) return
    const { x, y, rx, ry } = drag.current
    aim.current.rx = rx + (e.clientY - y) * 0.009
    aim.current.ry = ry + (e.clientX - x) * 0.009
    aim.current.redraw?.()
  }
  function onKey(e) {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 0.32 : -0.32
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') aim.current.ry += delta
    else aim.current.rx += delta
    aim.current.redraw?.()
  }
  function close() {
    if (selection) buttons.current[selection.id]?.focus({ preventScroll: true })
    select(null)
  }
  useEffect(() => {
    if (!selection) return
    const outside = (e) => {
      if (!stage.current?.contains(e.target)) select(null)
    }
    function esc(e) {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', esc)
    }
  }, [selection])
  return (
    <div className="network-display">
      <div
        className="network-stage"
        ref={stage}
        onPointerMove={move}
        onPointerLeave={() => {
          aim.current.x = -4
        }}
      >
        <ParticleCore stage={stage} aim={aim} />
        <OrbitLines hovered={hover || selection?.id} />
        <div
          className="rotator"
          data-cursor="drag"
          tabIndex="0"
          role="group"
          aria-label="3D intelligence core. Drag or use arrow keys to rotate."
          onKeyDown={onKey}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            select(null)
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, rx: aim.current.rx, ry: aim.current.ry }
          }}
          onLostPointerCapture={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        />
        {systems.map((system) => {
          const { id, name, x, y } = system
          return (
            <button
              key={id}
              ref={(el) => {
                buttons.current[id] = el
              }}
              className="system-node"
              style={{ left: x / 8 + '%', top: y / 7.2 + '%' }}
              data-cursor="node"
              aria-label={'Inspect ' + name + ' connection'}
              aria-expanded={selection === system}
              onClick={() => select(selection === system ? null : system)}
              onPointerEnter={() => setHover(id)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(id)}
              onBlur={() => setHover(null)}
            >
              <LogoMark system={system} />
              <i className="node-state" aria-hidden="true" />
              <span className="node-caption">{name}</span>
            </button>
          )
        })}
        {selection && (
          <div
            className="system-popover pop-in"
            role="region"
            aria-label={selection.name + ' connection'}
            key={selection.id}
          >
            <button className="close-node" aria-label="Close system details" onClick={close} autoFocus>
              <X size={17} />
            </button>
            <small>{selection.label}</small>
            <h3>{selection.name}</h3>
            <p>{selection.info}</p>
            <a href="/app/connectors">
              Open connectors <ArrowUpRight size={15} />
            </a>
          </div>
        )}
      </div>
      <CoreControls />
    </div>
  )
}
