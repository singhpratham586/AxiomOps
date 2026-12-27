import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Engine, Problem } from './engine.mjs'
import { dataset, evaluate } from './evaluate.mjs'
import { scenarios, fixtures, diagnose } from './scenarios.mjs'

function setup(t, path = ':memory:') {
  let time = Date.UTC(2026, 0, 1)
  const clock = () => time
  const db = new Engine(path, clock)
  const session = db.session()
  t.after(() => {
    if (db.db.isOpen) db.close()
  })
  const send = (action, data) => db.request(session, { tenant: 'retail', action, ...data }, true)
  const act = (action, data) => {
    const value = send(action, data)
    if (value instanceof Problem) throw value
    return value
  }
  const denied = (status, action, data) => {
    const value = send(action, data)
    assert.ok(value instanceof Problem, 'Expected a rejected action')
    assert.equal(value.status, status)
  }
  const get = (tenant = 'retail') => db.request(session, { tenant })
  const advance = (ms) => {
    time += ms
  }
  const find = (id, tenant) => get(tenant).incidents.find((i) => i.id === id)
  const investigate = (id, tenant = 'retail') => {
    act('investigate', { id, tenant })
    advance(12_000)
    return find(id, tenant)
  }
  return { db, session, clock, act, denied, get, advance, find, investigate }
}
const id = 'INC-1042'

test('paid but unshipped order progresses, retrieves records, and verifies exactly once', (t) => {
  const { db, get, act, advance, find } = setup(t)
  assert.equal(get().incidents[0].id, id)
  act('assign', { id, assignee: 'Alex Morgan' })
  act('investigate', { id })
  advance(2700)
  const running = find(id)
  assert.equal(running.status, 'Investigating')
  assert.equal(running.evidence.length, 2)
  assert.ok(running.progress > 0 && running.progress < 100)
  assert.equal(running.action, null)
  advance(6200)
  const item = find(id)
  assert.equal(item.status, 'Awaiting approval')
  assert.equal(item.hypotheses[0].title, 'Inventory mismatch')
  assert.equal(item.evidence.length, 5)
  assert.deepEqual(
    item.evidence.map((e) => e.source),
    ['Shopify', 'Stripe', 'SAP ERP', 'Snowflake', 'FedEx']
  )
  assert.equal(item.action.allowed, true)
  assert.match(item.action.title, /West/)
  assert.equal(item.evidence[0].fields.warehouse, 'East')
  const proposalId = item.action.proposalId
  act('approve', { id, proposalId })
  act('approve', { id, proposalId })
  assert.equal(find(id).status, 'Resolved')
  assert.equal(db.records({ tenant: 'retail', id })[0].fields.warehouse, 'West')
  assert.equal(find(id).evidence[0].fields.warehouse, 'East')
  assert.equal(find(id).timeline.filter((a) => a.label === 'Outcome verified').length, 1)
  assert.equal(db.get('SELECT count(*) n FROM executions WHERE tenant=? AND incident=?', 'retail', id).n, 1)
})

test('disallowed decisions, stale proposals, policy changes and expiry never execute', (t) => {
  const { db, act, denied, investigate, advance, get } = setup(t)
  const first = investigate(id).action.proposalId
  act('role', { role: 'Analyst' })
  denied(403, 'approve', { id, proposalId: first, role: 'Administrator' })
  denied(403, 'policy', { limit: 1 })
  act('role', { role: 'Approver' })
  act('reject', { id, proposalId: first })
  denied(409, 'approve', { id, proposalId: first })
  act('role', { role: 'Operations Manager' })
  const second = investigate(id).action.proposalId
  denied(409, 'approve', { id, proposalId: first })
  act('request', { id, proposalId: second })
  const third = investigate(id).action.proposalId
  act('policy', { limit: 1 })
  denied(409, 'approve', { id, proposalId: third })
  act('policy', { limit: 10000 })
  advance(31 * 60_000)
  denied(409, 'approve', { id, proposalId: third })
  assert.equal(db.get('SELECT count(*) n FROM executions WHERE tenant=? AND incident=?', 'retail', id).n, 0)
  assert.equal(get().audit.filter((e) => e.action === 'Action denied').length, 6)
})

test('offline connectors and changed records cannot pass execution checks', (t) => {
  const { db, act, denied, investigate } = setup(t)
  act('toggle', { id: 'warehouse' })
  denied(409, 'sync', { id: 'warehouse' })
  assert.equal(investigate(id).status, 'Blocked')
  act('toggle', { id: 'warehouse' })
  act('sync', { id: 'warehouse' })
  const { proposalId } = investigate(id).action
  act('toggle', { id: 'warehouse' })
  denied(409, 'approve', { id, proposalId })
  act('toggle', { id: 'warehouse' })
  // Simulate a connector that accepts the write but leaves its prior value
  // intact. The worker must detect this and roll back the entire approval.
  db.db.exec(`CREATE TEMP TRIGGER ignore_dispatch AFTER UPDATE ON records
    WHEN NEW.connector='orders' BEGIN
      UPDATE records SET fields=OLD.fields
      WHERE tenant=NEW.tenant AND incident=NEW.incident AND id=NEW.id;
    END;`)
  denied(409, 'approve', { id, proposalId })
  db.db.exec('DROP TRIGGER ignore_dispatch')
  assert.equal(db.get('SELECT count(*) n FROM executions WHERE tenant=? AND incident=?', 'retail', id).n, 0)
  assert.equal(db.incident('retail', id).status, 'Awaiting approval')
  db.run(
    'UPDATE records SET fields=? WHERE tenant=? AND incident=? AND connector=?',
    '{"eastStock":52,"westStock":0}',
    'retail',
    id,
    'warehouse'
  )
  denied(409, 'approve', { id, proposalId })
  assert.equal(db.records({ tenant: 'retail', id })[0].fields.warehouse, 'East')
})

test('conflicts and missing data block decisions for each category', (t) => {
  const { act, investigate } = setup(t)
  for (const variant of ['incomplete', 'conflict']) {
    const { createdId } = act('create', { category: 'Delayed shipment', variant, severity: 'Critical' })
    const item = investigate(createdId)
    assert.equal(item.status, 'Blocked')
    assert.equal(item.action, null)
    assert.match(item.step, /Conflicting|Insufficient/)
  }
  for (const [category, scenario] of Object.entries(scenarios)) {
    for (const variant of ['incomplete', 'conflict', 'standard', 'alternate']) {
      const finding = diagnose(category, fixtures(category, 1454, variant))
      const expected = ['standard', 'alternate'].includes(variant)
        ? scenario.rules[Number(variant === 'alternate')]
        : null
      assert.equal(finding.cause, expected)
    }
  }
})

test('cross-workspace mutation fails and settings, records and approvals stay scoped', (t) => {
  const { act, denied, get, investigate } = setup(t)
  const tenant = 'manufacturing'
  denied(404, 'assign', { tenant, id, assignee: 'Outside' })
  const initial = get(tenant)
  assert.equal(initial.incidents[0].id, 'INC-2042')
  assert.equal(
    initial.audit.some((a) => a.incidentId === id),
    false
  )
  act('policy', { limit: 1 })
  assert.equal(get(tenant).policy.limit, 50000)
  const { action } = investigate('INC-2042', tenant)
  const result = act('approve', { tenant, id: 'INC-2042', proposalId: action.proposalId })
  assert.equal(result.incidents.find((i) => i.id === 'INC-2042').status, 'Resolved')
  assert.equal(get().incidents[0].status, 'Open')
  const third = act('deploy', { name: 'Fixture tenant', domain: 'Retail', limit: 12 })
  assert.equal(third.policy.limit, 12)
  assert.equal(third.incidents[0].id, 'INC-3042')
  assert.equal(third.tenants.length, 3)
  denied(409, 'deploy', { name: 'Fixture tenant', domain: 'Retail' })
})

test('only valid published workflows run, optional updates preserve historical versions', (t) => {
  const { db, act, get, denied, advance, find } = setup(t)
  const first = get().workflows[0]
  denied(400, 'workflow', { ...first, steps: first.steps.filter((s) => s !== 'Request approval') })
  act('workflow', { ...first, published: false })
  denied(409, 'run', { id: first.id, incidentId: id })
  denied(409, 'workflow', first)
  act('workflow', { ...first, version: 2, steps: get().workflowSteps })
  const flow = get().workflows[0]
  assert.equal(flow.version, 3)
  assert.equal(db.all('SELECT * FROM workflows WHERE tenant=? AND id=?', 'retail', first.id).length, 3)
  const { createdId } = act('create', { category: 'Delayed shipment', severity: 'Low' })
  denied(409, 'run', { id: flow.id, incidentId: createdId })
  act('run', { id: flow.id, incidentId: id })
  advance(12000)
  act('approve', { id, proposalId: find(id).action.proposalId })
  assert.ok(find(id).timeline.some((a) => a.label === 'Owner notification'))
})

test('a delayed synthetic alert is emitted once, event detection also works on demand', (t) => {
  const { act, get, advance } = setup(t)
  const initial = get().incidents.length
  advance(65_000)
  assert.equal(get().incidents.length, initial + 1)
  advance(300_000)
  assert.equal(get().incidents.length, initial + 1)
  assert.equal(act('detect').incidents.length, initial + 2)
})

test('migration, persisted jobs, sessions and evidence survive restart', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'axiomops-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, 'test.sqlite')
  const { db, session, clock, act, advance, get } = setup(t, path)
  act('investigate', { id })
  advance(2500)
  get()
  db.close()
  advance(7500)
  const reopened = new Engine(path, clock)
  try {
    assert.equal(reopened.get('PRAGMA user_version').user_version, 1)
    assert.equal(reopened.all('PRAGMA foreign_key_check').length, 0)
    const state = reopened.request(session, { tenant: 'retail' })
    assert.equal(state.incidents[0].status, 'Awaiting approval')
    assert.equal(state.incidents[0].evidence.length, 5)
  } finally {
    reopened.close()
  }
})

test('evaluation reproducibility and interpretable synthetic failures', () => {
  for (const domain of ['Retail', 'Manufacturing']) {
    const first = evaluate(domain),
      second = evaluate(domain)
    assert.equal(first.samples, 120)
    assert.deepEqual(first.cases, second.cases)
    assert.equal(new Set(dataset(domain).map((c) => c.id)).size, 120)
    assert.ok(first.cases.some((c) => c.expected !== c.predicted && c.scenario.endsWith('shifted')))
    assert.ok(first.results.every((result) => Number.isFinite(result.latency)))
  }
})

test('HTTP API serves JSON, persists the role by cookie and rejects malformed requests', async (t) => {
  process.env.AXIOM_DB = ':memory:'
  const { handleApi } = await import('./api.mjs')
  const server = createServer(handleApi)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  const response = await fetch(base + 'state')
  const cookie = response.headers.get('set-cookie').split(';')[0]
  const post = (body) =>
    fetch(base + 'action', { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body })
  assert.equal((await response.json()).tenant, 'retail')
  assert.equal((await post('}')).status, 400)
  assert.equal((await post('x'.repeat(20000))).status, 413)
  assert.equal((await fetch(base + 'state?tenant=unknown')).status, 404)
  assert.equal((await fetch(base + 'action')).status, 405)
  assert.equal((await (await fetch(base + 'telemetry')).json()).connectors.length, 6)
  assert.equal((await (await fetch(base + 'evaluate')).json()).samples, 120)
  assert.equal((await post(JSON.stringify({ tenant: 'retail', action: 'role', role: 'Viewer' }))).status, 200)
  const denied = await post(JSON.stringify({ tenant: 'retail', action: 'investigate', id }))
  assert.equal(denied.status, 403)
  assert.equal((await denied.json()).correlationId, denied.headers.get('x-request-id'))
})
