import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findings, free, model } from './ai.mjs'
import { cookie } from './auth.mjs'
import { protect, reveal, token } from './db.mjs'
import { randomBytes } from 'node:crypto'

test('the model allowlist fails closed for a new fee or a different model', () => {
  const pricing = { input: '0', output: '0' }
  assert.equal(free({ id: model, pricing }), true)
  for (const entry of [
    { id: model },
    { id: 'unknown', pricing },
    { id: model, pricing: { input: '0' } },
    { id: model, pricing: { ...pricing, input: '0.00002' } },
    { id: model, pricing: { ...pricing, request: '1' } },
  ])
    assert.ok(!free(entry))
})
test('only literal evidence from the current incident can be cited', () => {
  const item = { title: 'Jobs pending', description: 'Three imports are delayed.' }
  const result = {
    cause: 'Check worker',
    plan: 'Review the activity log.',
    evidence: ['Three imports', 'unknown reference'],
  }
  assert.deepEqual(findings(result, item).evidence, ['Three imports'])
  assert.throws(() => findings({ ...result, evidence: ['invented'] }, item))
  assert.throws(() => findings({ ...result, plan: false }, item))
})
test('credential encryption binds the repository and workspace', () => {
  process.env.AXIOM_KEY = randomBytes(32).toString('hex')
  const secret = token()
  const ciphertext = protect(secret, 'one')
  assert.equal(reveal(ciphertext, 'one'), secret)
  assert.throws(() => reveal(ciphertext, 'two'))
})
test('hosted cookies are restricted to one host and use HTTP-only delivery', () => {
  process.env.VERCEL = '1'
  assert.match(
    cookie('opaque'),
    /^__Host-axiom_session=opaque; Path=\/; Max-Age=43200; HttpOnly; SameSite=Lax; Secure$/
  )
  assert.match(cookie(''), /Max-Age=0/)
})
