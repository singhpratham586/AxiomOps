import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useMotion } from './useMotion.js'
import './cursor.css'

const native = [
  'input',
  'textarea',
  'select',
  'option',
  'label',
  'iframe',
  'video',
  'audio',
  'dialog',
  '[popover]',
  '[contenteditable]',
  '[data-cursor="native"]',
  '[role="textbox"]',
  '[role="slider"]',
  '[role="combobox"]',
  '[role="spinbutton"]',
  ':disabled',
  '[aria-disabled="true"]',
].join(',')
const interactive = [
  '[data-cursor]',
  '[data-magnetic]',
  'a[href]',
  'button',
  'summary',
  '[role="link"]',
  '[role="button"]',
  '[role="tab"]',
  '[role="switch"]',
  '[role="menuitem"]',
  '[role="option"]',
].join(',')

function place(el, x, y) {
  el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)'
}

function attachCursor(layer, lowPower) {
  const root = document.documentElement
  const dot = layer.querySelector('.ax-dot')
  const ring = layer.querySelector('.ax-ring')
  const tail = [...layer.querySelectorAll('.ax-tail')]
  const controller = new AbortController()
  const listen = (type, handler) =>
    window.addEventListener(type, handler, {
      signal: controller.signal,
      passive: true,
      capture: true,
    })
  let x = 0,
    y = 0,
    rx = 0,
    ry = 0,
    time = 0,
    frame = 0
  let magnet,
    target,
    visible = false
  const easing = (delta, tau) => 1 - Math.exp(-delta / tau)

  function release() {
    if (!magnet) return
    magnet.content.style.removeProperty('--ax-offset')
    magnet.content.removeAttribute('data-ax-attracted')
    magnet = null
  }

  function attract(button) {
    if (lowPower) return
    if (!button) {
      if (magnet) {
        magnet.active = false
        magnet.dx = magnet.dy = 0
      }
      return
    }
    if (magnet?.button !== button) {
      release()
      const content = button.querySelector('[data-magnetic-content]') || button
      if (getComputedStyle(content).translate !== 'none') return
      magnet = { button, content, box: button.getBoundingClientRect(), x: 0, y: 0 }
      content.setAttribute('data-ax-attracted', '')
    }
    const { width, height, left, top } = magnet.box
    const strength = magnet.content === button ? 2.5 : 4
    const pull = (v) => Math.max(-1, Math.min(1, v)) * strength
    magnet.active = true
    magnet.dx = pull(((x - left) / Math.max(1, width)) * 2 - 1)
    magnet.dy = pull(((y - top) / Math.max(1, height)) * 2 - 1)
  }

  // The point follows input exactly. Only the reticle, trail and magnetic
  // offset are eased. Stop scheduling frames when all three have settled.
  function paint(now) {
    frame = 0
    const dt = Math.max(1, Math.min(64, now - time))
    time = now
    const lag = Math.hypot(x - rx, y - ry)
    const k = Math.max(easing(dt, 44), 1 - 21 / Math.max(lag, 1))
    rx += (x - rx) * k
    ry += (y - ry) * k
    place(ring, rx, ry)
    const speed = lag < 0.2 ? 0 : Math.min(1, lag / 24)
    tail.forEach((el, i) => {
      const t = (i + 1) * 0.2
      place(el, x + (rx - x) * t, y + (ry - y) * t)
      el.style.opacity = String(speed * (1 - t) * 0.68)
    })
    let settling = speed > 0
    if (magnet) {
      const m = magnet
      m.x += (m.dx - m.x) * easing(dt, 70)
      m.y += (m.dy - m.y) * easing(dt, 70)
      m.content.style.setProperty('--ax-offset', m.x.toFixed(2) + 'px ' + m.y.toFixed(2) + 'px')
      if (Math.hypot(m.dx - m.x, m.dy - m.y) > 0.02) settling = true
      else if (!m.active) release()
    }
    if (settling) frame = requestAnimationFrame(paint)
  }

  function ripple(node) {
    if (lowPower || !layer.animate) return
    const wave = document.createElement('span')
    wave.className = 'ax-wave'
    wave.style.left = x + 'px'
    wave.style.top = y + 'px'
    layer.appendChild(wave)
    const animation = wave.animate(
      [
        { opacity: node ? 0.66 : 0.5, transform: node ? 'scale(1)' : 'scale(0.4)' },
        { opacity: 0, transform: node ? 'scale(3.2)' : 'scale(2.1)' },
      ],
      { duration: node ? 720 : 460, easing: 'cubic-bezier(.19,.65,.39,1)' }
    )
    animation.onfinish = () => wave.remove()
  }

  function hide() {
    if (!visible) return
    delete root.dataset.axPointer
    layer.removeAttribute('data-down')
    visible = false
    target = null
    cancelAnimationFrame(frame)
    frame = 0
    release()
    layer.querySelectorAll('.ax-wave').forEach((el) => el.remove())
  }

  function track(event) {
    const el = event.target
    if (
      event.pointerType !== 'mouse' ||
      !(el instanceof Element) ||
      event.clientX >= root.clientWidth ||
      event.clientY >= root.clientHeight ||
      document.pointerLockElement ||
      el.closest(native) ||
      (event.buttons && document.getSelection()?.isCollapsed === false)
    ) {
      hide()
      return
    }
    x = event.clientX
    y = event.clientY
    place(dot, x, y)
    if (!visible) {
      visible = true
      rx = x
      ry = y
      place(ring, x, y)
      tail.forEach((el) => {
        el.style.opacity = '0'
      })
      root.dataset.axPointer = ''
    }
    const item = el.closest(interactive)
    const mode = item?.dataset.cursor || (item ? 'select' : 'idle')
    if (item !== target || layer.dataset.mode !== mode) {
      layer.dataset.mode = mode
      target = item
      if (mode === 'node') ripple(true)
    }
    attract(el.closest('[data-magnetic]'))
    if (!frame) {
      time = performance.now() - 16
      frame = requestAnimationFrame(paint)
    }
  }

  listen('pointermove', track)
  listen('pointerover', (e) => {
    if (visible) track(e)
  })
  listen('pointerout', (e) => {
    if (!e.relatedTarget) hide()
  })
  listen('pointerdown', (e) => {
    if (e.button !== 0) return hide()
    track(e)
    if (visible) {
      layer.setAttribute('data-down', '')
      ripple(false)
    }
  })
  listen('pointerup', () => layer.removeAttribute('data-down'))
  listen('scroll', release)
  listen('blur', (e) => {
    if (e.target === window) hide()
  })
  for (const event of ['keydown', 'pointercancel', 'dragstart', 'pagehide', 'visibilitychange', 'resize']) {
    listen(event, hide)
  }
  return () => {
    controller.abort()
    hide()
  }
}

export default function Cursor() {
  const layer = useRef(null)
  const { lowPower, cursorEnabled, cursorAvailable } = useMotion()
  const enabled = cursorAvailable && cursorEnabled
  useEffect(() => {
    if (enabled && layer.current) return attachCursor(layer.current, lowPower)
  }, [enabled, lowPower])

  if (!enabled) return null
  return createPortal(
    <div className="ax-pointer" aria-hidden="true" ref={layer}>
      {!lowPower && [0, 1, 2, 3].map((i) => <i className="ax-tail" key={i} />)}
      <div className="ax-ring">
        <div className="ax-orbit" />
        <svg
          viewBox="-24 -24 48 48"
          width="48"
          height="48"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path className="ax-select" d="M-9-13h-4v4M9-13h4v4M13 9v4H9M-9 13h-4V9" />
          <path className="ax-drag" d="M-10-3l-3 3 3 3M10-3l3 3-3 3" />
          <path className="ax-node" d="M-23 0h6M17 0h6M0-23v6M0 17v6" />
          <g className="ax-investigate">
            <circle r="9" />
            <path d="M6.4 6.4L13 13" />
          </g>
        </svg>
      </div>
      <i className="ax-dot" />
    </div>,
    document.body
  )
}
