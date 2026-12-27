// The demo database is reconstructed for a single request. Only a server-issued
// envelope may hydrate it. It contains rows, never executable SQL or DB files.
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { Engine, Problem, ensure } from './engine.mjs'
import { connectorState, telemetry } from './snapshot.mjs'
import { evaluate } from './evaluate.mjs'

const tables = [
  'tenants',
  'connectors',
  'incidents',
  'records',
  'evidence',
  'executions',
  'audit',
  'workflows',
  'sessions',
]
const maxSnapshot = 480000
const maxBytes = 4000000
const purpose = Buffer.from('axiomops:synthetic:v1')
export const lifetime = 12 * 60 * 60 * 1000

function seal(key, engine, expires) {
  const rows = tables.map((name) => engine.all('SELECT * FROM ' + name).map((row) => Object.values(row)))
  const body = Buffer.from(JSON.stringify({ expires, rows }))
  ensure(
    body.length <= maxBytes,
    'The demo has reached its storage limit. Reset site data to start over.',
    413
  )
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(purpose)
  const data = Buffer.concat([cipher.update(gzipSync(body, { level: 3 })), cipher.final()])
  const result = Buffer.concat([nonce, cipher.getAuthTag(), data]).toString('base64url')
  ensure(result.length <= maxSnapshot, 'Demo storage limit reached. Reset site data to start over.', 413)
  return result
}
function unpack(key, token, now) {
  ensure(typeof token === 'string' && token.length <= maxSnapshot, 'Invalid checkpoint.', 400)
  let snapshot
  try {
    const buf = Buffer.from(token, 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12))
    decipher.setAAD(purpose)
    decipher.setAuthTag(buf.subarray(12, 28))
    const zipped = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()])
    snapshot = JSON.parse(gunzipSync(zipped, { maxOutputLength: maxBytes }))
  } catch {
    throw new Problem(410, 'This demo could not be restored. Reload for a new session.')
  }
  ensure(snapshot.expires > now, 'Demo expired. Reload to start a new session.', 410)
  return snapshot
}
function restore(engine, rows) {
  engine.transaction(() => {
    for (const [idx, table] of tables.entries()) {
      const items = rows[idx]
      if (!items.length) continue
      const sql = 'INSERT INTO ' + table + ' VALUES (' + items[0].map(() => '?').join(',') + ')'
      for (const item of items) engine.run(sql, ...item)
    }
  })
}

export function exchange(input, key, now = Date.now()) {
  ensure(input && typeof input === 'object' && !Array.isArray(input), 'Invalid input.')
  const { route, tenant, checkpoint, command } = input
  ensure(['state', 'action', 'telemetry', 'evaluate'].includes(route), 'Unsupported operation.', 404)
  const write = route === 'action'
  if (write) {
    ensure(
      command && typeof command === 'object' && !Array.isArray(command) && command.tenant === tenant,
      'Invalid command.'
    )
    ensure(Buffer.byteLength(JSON.stringify(command)) <= 16384, 'Command too large.', 413)
    ensure(checkpoint, 'Open a workspace before taking action.', 409)
  }
  const prior = checkpoint ? unpack(key, checkpoint, now) : null
  const engine = new Engine(':memory:', () => now, !prior)
  try {
    if (prior) restore(engine, prior.rows)
    const workspace = engine.tenant(tenant)
    if (route === 'telemetry') {
      const connectors = connectorState(engine, tenant).map(({ id, status, records }) => ({
        id,
        status,
        records,
      }))
      const online = connectors.filter((c) => c.status === 'Connected').length
      return { data: { ...telemetry(now, online), online, connectors, simulated: true } }
    }
    if (route === 'evaluate') return { data: evaluate(workspace.domain) }
    const session = engine.session(engine.get('SELECT id FROM sessions LIMIT 1')?.id)
    const before = engine.get('SELECT total_changes() AS n').n
    const result = engine.request(session, write ? command : { tenant }, write)
    const changed = engine.get('SELECT total_changes() AS n').n !== before
    const expires = prior?.expires || now + lifetime
    const next = !prior || changed ? seal(key, engine, expires) : undefined
    if (result instanceof Problem)
      return { data: { error: result.message }, status: result.status, checkpoint: next, expires }
    return { data: result, checkpoint: next, expires }
  } finally {
    engine.close()
  }
}
