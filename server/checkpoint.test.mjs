import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { exchange, lifetime } from './checkpoint.mjs'

test('a hosted visitor resumes across fresh SQLite instances, with an independent second visitor', () => {
  const key = randomBytes(32),
    now = Date.now()
  const visit = (checkpoint, command, delta = 0) =>
    exchange({ route: command ? 'action' : 'state', tenant: 'retail', checkpoint, command }, key, now + delta)
  const first = visit()
  const id = 'INC-1042',
    tenant = 'retail'
  const started = visit(first.checkpoint, { tenant, id, action: 'investigate' })
  const ready = visit(started.checkpoint, undefined, 12000)
  const item = ready.data.incidents.find((i) => i.id === id)
  assert.equal(item.status, 'Awaiting approval')
  assert.equal(item.evidence.length, 5)
  const done = visit(
    ready.checkpoint,
    { tenant, id, action: 'approve', proposalId: item.action.proposalId },
    12500
  )
  const restored = visit(done.checkpoint, undefined, 13000)
  assert.equal(restored.data.incidents.find((i) => i.id === id).status, 'Resolved')
  assert.equal(
    restored.data.audit.filter((i) => i.action === 'Action executed' && i.incidentId === id).length,
    1
  )
  assert.equal(visit().data.incidents.find((i) => i.id === id).status, 'Open')
  assert.throws(
    () => visit(ready.checkpoint, undefined, lifetime + 5),
    (e) => e.status === 410
  )
  assert.throws(
    () => visit('corrupt' + ready.checkpoint),
    (e) => e.status === 410
  )
  assert.throws(
    () => visit(null, { tenant, id, action: 'approve' }),
    (e) => e.status === 409
  )
})
test('role changes and denied actions survive public snapshot restoration', () => {
  const key = randomBytes(32),
    tenant = 'retail'
  const initial = exchange({ route: 'state', tenant }, key)
  const change = exchange(
    {
      route: 'action',
      tenant,
      checkpoint: initial.checkpoint,
      command: { tenant, action: 'role', role: 'Viewer' },
    },
    key
  )
  const denial = exchange(
    {
      route: 'action',
      tenant,
      checkpoint: change.checkpoint,
      command: { tenant, action: 'investigate', id: 'INC-1042' },
    },
    key
  )
  assert.equal(denial.status, 403)
  assert.equal(
    exchange({ route: 'state', tenant, checkpoint: denial.checkpoint }, key).data.user.role,
    'Viewer'
  )
})
