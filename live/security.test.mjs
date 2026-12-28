import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rank } from './ai.mjs'
import { guides } from './guides.mjs'
import { vectors, sourceHash } from './vectors.mjs'
import { digest } from './db.mjs'
import { cookie } from './auth.mjs'
import { protect, reveal, token } from './db.mjs'
import { randomBytes } from 'node:crypto'

test('the checked-in reference vectors match the guide library', () => {
  assert.equal(sourceHash, digest(JSON.stringify(guides)))
  assert.equal(guides.length, vectors.length)
  for (const [i, v] of vectors.entries()) {
    const input = new Float32Array(Uint8Array.from(Buffer.from(v, 'base64')).buffer)
    const { first, matched, related } = rank(input, [{ id: 'INC-1', embedding: v }])
    assert.equal(input.length, 384)
    assert.equal(first.guide[0], guides[i][0])
    assert.equal(matched, true)
    assert.equal(related[0].id, 'INC-1')
  }
})
test('weak vectors do not produce a diagnosis', () =>
  assert.equal(rank(new Float32Array(384)).matched, false))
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
