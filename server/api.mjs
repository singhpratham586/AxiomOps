import { randomUUID } from 'node:crypto'
import { Engine, Problem, ensure } from './engine.mjs'
import { connectorState, telemetry } from './snapshot.mjs'

const clients = new Map()
const maxBytes = 16 * 1024
let engine

function limit(req) {
  const ip = req.socket.remoteAddress
  const now = Date.now()
  for (const [k, v] of clients) if (v.until <= now) clients.delete(k)
  const bucket = clients.get(ip) ?? { until: now + 60_000, count: 0 }
  bucket.count++
  clients.set(ip, bucket)
  ensure(bucket.count <= 300, 'Too many demo requests. Retry in a minute.', 429)
}

async function parse(req) {
  ensure(
    req.headers['content-type']?.split(';')[0].trim() === 'application/json',
    'Expected a JSON body.',
    415
  )
  const parts = []
  let size = 0
  for await (const part of req) {
    size += part.length
    ensure(size <= maxBytes, 'Request body is too large.', 413)
    parts.push(part)
  }
  try {
    const value = JSON.parse(Buffer.concat(parts).toString('utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {
    /* Use one safe, consistent validation error. */
  }
  throw new Problem(400, 'Expected a JSON object.')
}

export async function handleApi(req, res) {
  const correlationId = randomUUID()
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Request-ID', correlationId)
  try {
    limit(req)
    const { pathname, searchParams } = new URL(req.url, 'http://localhost')
    ensure(
      ['/api/state', '/api/action', '/api/evaluate', '/api/telemetry'].includes(pathname),
      'Endpoint not found.',
      404
    )
    const write = pathname === '/api/action'
    ensure(req.method === (write ? 'POST' : 'GET'), 'Method not allowed.', 405)
    const body = write ? await parse(req) : { tenant: searchParams.get('tenant') ?? 'retail' }
    engine ??= new Engine(process.env.AXIOM_DB || 'data/axiomops.sqlite')
    const { id: tenant, domain } = engine.tenant(body.tenant)
    let output
    if (pathname === '/api/telemetry') {
      const connectors = connectorState(engine, tenant).map(({ id, status, records }) => ({
        id,
        status,
        records,
      }))
      const online = connectors.filter((c) => c.status === 'Connected').length
      output = { ...telemetry(Date.now(), online), online, connectors, simulated: true }
    } else if (pathname === '/api/evaluate') {
      output = (await import('./evaluate.mjs')).evaluate(domain)
    } else {
      const token = req.headers.cookie?.match(/(?:^|;\s*)axiom_demo=([\da-f-]{36})(?:;|$)/)?.[1]
      const session = engine.session(token)
      if (session.fresh)
        res.setHeader(
          'Set-Cookie',
          'axiom_demo=' +
            session.id +
            '; HttpOnly; SameSite=Strict; Max-Age=43200; Path=/api' +
            (req.socket.encrypted ? '; Secure' : '')
        )
      output = engine.request(session, body, write)
      if (output instanceof Problem) throw output
    }
    res.end(JSON.stringify(output))
  } catch (err) {
    const known = err instanceof Problem
    if (!known) console.error(JSON.stringify({ correlationId, error: err.code || err.name }))
    res.statusCode = known ? err.status : 500
    res.end(
      JSON.stringify({
        error: known ? err.message : 'The demo could not process this request.',
        correlationId,
      })
    )
  }
}
