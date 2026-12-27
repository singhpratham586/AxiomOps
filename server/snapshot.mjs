import { categoriesFor, normalize, diagnose } from './scenarios.mjs'

const iso = (t) => (t == null ? null : new Date(t).toISOString())
const label = (k) =>
  (k.charAt(0).toUpperCase() + k.slice(1)).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
const summarize = (fields) =>
  Object.entries(normalize(fields))
    .map(([k, v]) => {
      const key = label(k)
      return key[0].toUpperCase() + key.slice(1) + ' · ' + v
    })
    .join('  /  ')

export { telemetry } from '../shared/traffic.js'
import { telemetry } from '../shared/traffic.js'

function graph(item, rows, retrieved) {
  const root = { id: item.id, type: 'Incident', label: item.id, related: [] }
  const entities = [root]
  function add(parent, id, type, label) {
    const node = { id, type, label, related: [parent.id] }
    parent.related.push(id)
    entities.push(node)
    return node
  }
  for (const row of rows) {
    const record = add(root, 'R-' + row.id, row.entity_type, row.ref)
    const data = normalize(row.fields)
    if (data.customer) add(record, data.customer, 'Customer', data.customer)
    if (retrieved.some((e) => e.id === row.id)) add(record, row.id, 'Evidence', row.id)
  }
  return entities
}

function incidentView(db, item, now, audit) {
  const { id, title, description, category, severity, assignee, impact, status } = item
  const rows = db.records(item)
  const evidence = db.evidence(item)
  const complete = item.step >= rows.length + 1 || status === 'Blocked'
  const hypotheses = complete && evidence.length ? diagnose(category, evidence).hypotheses : []
  const action = JSON.parse(item.proposal)
  if (action)
    Object.assign(
      action,
      status === 'Resolved'
        ? { allowed: true, policy: 'Approved and verified in the simulated target system.' }
        : db.validate(item, action, rows, now)
    )
  const running = rows[item.step]
    ? 'Reading ' + rows[item.step].source
    : item.step === rows.length
      ? 'Correlating evidence'
      : 'Checking policy'
  const step = {
    Open: item.run ? 'Further investigation requested' : 'Ready to investigate',
    'Awaiting approval': 'Waiting for human approval',
    Resolved: 'Outcome verified',
    Rejected: 'Proposal rejected',
    Blocked: item.limitation,
    Investigating: running,
  }[status]
  return {
    id,
    title,
    description,
    category,
    severity,
    assignee,
    impact,
    status,
    step,
    action,
    hypotheses,
    createdAt: iso(item.created),
    updatedAt: iso(item.updated),
    resolvedAt: iso(item.resolved),
    progress: Math.round((item.step * 100) / (rows.length + 2)),
    evidence: evidence.map(({ id, source, record, fields, retrieved }) => ({
      id,
      source,
      record,
      detail: summarize(fields),
      fields,
      retrievedAt: iso(retrieved),
    })),
    entities: graph(item, rows, evidence),
    timeline: audit.map(({ at, action, detail, actor }) => ({ at, label: action, detail, actor })),
  }
}

export function connectorState(db, tenant) {
  return db
    .all(
      `SELECT c.id,c.name,c.type,c.online,c.synced,
    (SELECT count(*) FROM records r WHERE r.tenant=c.tenant AND r.connector=c.id) AS records
    FROM connectors c WHERE c.tenant=? ORDER BY c.rowid`,
      tenant
    )
    .map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
      status: c.online ? 'Connected' : 'Offline',
      syncedAt: iso(c.synced),
      records: c.records,
    }))
}

export function snapshot(db, tenant, role, now) {
  const workspace = db.tenant(tenant)
  const connectors = connectorState(db, tenant)
  const audit = db
    .all(
      `SELECT id,at,actor,incident AS incidentId,run,action,detail FROM audit
    WHERE tenant=? ORDER BY at DESC,id DESC`,
      tenant
    )
    .map(({ id, at, ...event }) => ({
      ...event,
      id: 'EVT-' + id,
      at: iso(at),
      correlationId: event.incidentId ? event.incidentId + '-' + event.run : 'EVT-' + id,
    }))
  const timelines = new Map()
  for (const event of audit) {
    const key = event.incidentId
    if (!timelines.has(key)) timelines.set(key, [])
    timelines.get(key).push(event)
  }
  const incidents = db
    .all(
      `SELECT * FROM incidents WHERE tenant=?
    ORDER BY status='Resolved',created DESC,id DESC`,
      tenant
    )
    .map((item) => incidentView(db, item, now, timelines.get(item.id) ?? []))
  return {
    tenant,
    tenants: db.all('SELECT id,name,domain FROM tenants ORDER BY rowid'),
    user: { name: 'Alex Morgan', role },
    now: iso(now),
    simulated: true,
    categories: categoriesFor(workspace.domain),
    policy: { limit: workspace.amount_limit },
    connectors,
    incidents,
    audit,
    workflows: db.workflows(tenant),
    telemetry: telemetry(now, connectors.filter((c) => c.status === 'Connected').length),
  }
}
