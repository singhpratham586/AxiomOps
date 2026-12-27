import { useSyncExternalStore } from 'react'

const pauseKey = 'axiomops.motionPaused'
const cursorKey = 'axiomops.cursorEnabled'
const subscribers = new Set()
let preferences
let media
let snapshot

function load(key, fallback) {
  try {
    const value = window.localStorage.getItem(key)
    if (value != null) return value === 'true'
  } catch {
    // A private browsing session can still keep its settings in memory.
  }
  return fallback
}

function flip(key) {
  preferences[key] = !preferences[key]
  try {
    window.localStorage.setItem(key, String(preferences[key]))
  } catch {
    // Storage can be blocked or full.
  }
  refresh()
}

const toggle = () => flip(pauseKey)
const toggleCursor = () => flip(cursorKey)
const server = {
  reduced: true,
  prefersReduced: true,
  paused: false,
  lowPower: true,
  cursorAvailable: false,
  cursorEnabled: false,
  toggle,
  toggleCursor,
}

function read() {
  preferences ??= {
    [pauseKey]: load(pauseKey, false),
    [cursorKey]: load(cursorKey, true),
  }
  media ??= {
    motion: window.matchMedia('(prefers-reduced-motion: reduce)'),
    contrast: window.matchMedia('(forced-colors: active), (prefers-contrast: more)'),
    mouse: window.matchMedia('(hover: hover) and (pointer: fine)'),
  }
  const cores = navigator.hardwareConcurrency || Infinity
  const memory = navigator.deviceMemory || Infinity
  const lowPower =
    !!navigator.connection?.saveData || cores <= 2 || memory <= 2 || (cores <= 4 && memory <= 4)
  const prefersReduced = media.motion.matches
  const paused = preferences[pauseKey]
  const reduced = prefersReduced || paused
  const cursorAvailable = !reduced && !media.contrast.matches && media.mouse.matches
  return {
    reduced,
    prefersReduced,
    paused,
    lowPower,
    cursorAvailable,
    cursorEnabled: preferences[cursorKey],
    toggle,
    toggleCursor,
  }
}

function refresh() {
  const next = read()
  const root = document.documentElement.dataset
  root.motion = next.reduced ? 'reduced' : 'full'
  root.power = next.lowPower ? 'low' : 'normal'
  root.cursorEnabled = String(next.cursorAvailable && next.cursorEnabled)
  if (snapshot && Object.keys(next).every((key) => snapshot[key] === next[key])) return
  snapshot = next
  subscribers.forEach((notify) => notify())
}

function sync(event) {
  if (!event.key || event.key === pauseKey) preferences[pauseKey] = load(pauseKey, false)
  if (!event.key || event.key === cursorKey) preferences[cursorKey] = load(cursorKey, true)
  refresh()
}

function subscribe(notify) {
  subscribers.add(notify)
  if (subscribers.size === 1) {
    refresh()
    Object.values(media).forEach((query) => query.addEventListener('change', refresh))
    navigator.connection?.addEventListener?.('change', refresh)
    window.addEventListener('storage', sync)
  }

  return () => {
    subscribers.delete(notify)
    if (subscribers.size) return
    Object.values(media).forEach((query) => query.removeEventListener('change', refresh))
    navigator.connection?.removeEventListener?.('change', refresh)
    window.removeEventListener('storage', sync)
    const root = document.documentElement.dataset
    delete root.motion
    delete root.power
    delete root.cursorEnabled
    snapshot = undefined
  }
}

const getSnapshot = () => (snapshot ??= read())
const getServerSnapshot = () => server

// One observer and one settings store shared by the scene, controls and cursor.
export function useMotion() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
