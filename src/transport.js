// Keep the four local API contracts intact. In hosted mode Vercel handles one
// stateless exchange, carrying forward the latest authenticated browser snapshot.
import { telemetry } from '../shared/traffic.js'
const name = 'axiomops.demo.v1'
let fallback
let lastTraffic
let queue = Promise.resolve()
function read() {
  try {
    const value = JSON.parse(localStorage.getItem(name) || 'null') || fallback
    return value?.expires > Date.now() ? value : null
  } catch {
    return fallback?.expires > Date.now() ? fallback : null
  }
}
function save(value) {
  fallback = value
  try {
    if (value) localStorage.setItem(name, JSON.stringify(value))
    else localStorage.removeItem(name)
  } catch {
    if (!value) return
    throw Error('Enable site storage to save demo progress.')
  }
}
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
async function hosted(path, init) {
  const url = new URL(path, location.origin)
  const command = init.body ? JSON.parse(init.body) : undefined
  const tenant = command?.tenant || url.searchParams.get('tenant') || 'retail'
  const route = url.pathname.slice(5)
  const current = read()
  if (
    route === 'telemetry' &&
    lastTraffic &&
    lastTraffic.until > Date.now() &&
    lastTraffic.token === current?.token
  ) {
    return json({ ...lastTraffic.data, ...telemetry(Date.now(), lastTraffic.data.online) })
  }
  const response = await fetch('/api/demo', {
    method: 'POST',
    signal: init.signal,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ route, tenant, command, checkpoint: current?.token }),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    return json({ error: 'The demo service is unavailable.' }, 503)
  const result = await response.json()
  if (response.status === 410) {
    save(null)
    if (route !== 'action' && current) return hosted(path, init)
  }
  if (result.checkpoint) save({ token: result.checkpoint, expires: result.expires })
  if (route === 'telemetry' && response.ok)
    lastTraffic = { until: Date.now() + 60000, data: result.data, token: current?.token }
  return json(result.data || { error: 'Unexpected demo response.' }, response.status)
}
export function request(path, init = {}) {
  if (!__AXIOM_HOSTED__) return fetch(path, init)
  const task = () => hosted(path, init)
  if (navigator.locks?.request) return navigator.locks.request(name, task)
  const ongoing = queue.then(task, task)
  queue = ongoing.catch(() => {})
  return ongoing
}
