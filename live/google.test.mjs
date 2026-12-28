import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, SignJWT } from 'jose'
import { googleConfig, checkedClaims } from './google.mjs'

const { publicKey, privateKey } = await generateKeyPair('RS256')
const clientId = '123456789-test.apps.googleusercontent.com'
const profile = {
  sub: 'google-profile-1',
  email: 'operator@example.org',
  email_verified: true,
  hd: 'example.org',
  name: 'Ava',
  nonce: 'request-one',
  azp: clientId,
}
const sign = (overrides = {}) =>
  new SignJWT({ ...profile, ...overrides })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(overrides.iss || 'https://accounts.google.com')
    .setAudience(overrides.aud || clientId)
    .setIssuedAt()
    .setExpirationTime(overrides.exp || '5m')
    .sign(privateKey)
const verify = async (changes = {}, key = publicKey) =>
  checkedClaims(await sign(changes), profile.nonce, clientId, key)
delete process.env.GOOGLE_WORKSPACE_DOMAINS
delete process.env.GOOGLE_ALLOW_PERSONAL
delete process.env.GOOGLE_CLIENT_ID

test('Sign-in is disabled without a web client and defaults to managed identities', async () => {
  assert.deepEqual(googleConfig(), { configured: false, workspaceOnly: true })
  process.env.GOOGLE_CLIENT_ID = clientId
  assert.equal(googleConfig().configured, true)
  assert.deepEqual(await verify(), { sub: profile.sub, email: profile.email, name: profile.name })
  await assert.rejects(verify({ hd: undefined }), { status: 403 })
  await assert.rejects(verify({ email_verified: false }), { status: 403 })
})
test('Signed assertions must belong to this origin’s client and sign-in request', async () => {
  for (const change of [
    { nonce: 'unrelated' },
    { azp: 'different' },
    { aud: 'other' },
    { iss: 'https://example.org' },
    { exp: 1 },
  ]) {
    await assert.rejects(verify(change), { status: 401 })
  }
  await assert.rejects(verify({}, (await generateKeyPair('RS256')).publicKey), { status: 401 })
})
test('Domain allowlist uses the verified hosted domain independent of email suffix', async () => {
  process.env.GOOGLE_WORKSPACE_DOMAINS = 'Example.org, contractor.example'
  assert.equal((await verify()).sub, profile.sub)
  await assert.rejects(verify({ hd: 'other.org' }), { status: 403 })
  await assert.rejects(verify({ hd: undefined }), { status: 403 })
})
test('Gmail is opt-in, keeps the managed allowlist and excludes other consumer emails', async () => {
  process.env.GOOGLE_WORKSPACE_DOMAINS = 'Example.org'
  const gmail = { hd: undefined, email: 'person@gmail.com' }
  await assert.rejects(verify(gmail), { status: 403 })
  process.env.GOOGLE_ALLOW_PERSONAL = 'true'
  assert.equal(googleConfig().workspaceOnly, false)
  assert.equal((await verify(gmail)).email, gmail.email)
  assert.equal((await verify()).sub, profile.sub)
  for (const changes of [
    { ...gmail, email_verified: false },
    { ...gmail, hd: 'unlisted.example' },
    { ...gmail, hd: '' },
    { ...gmail, hd: null },
    { ...gmail, email: 'person@example.org' },
    { ...gmail, email: 'person@othergmail.com' },
    { ...gmail, email: 'person@gmail.com.example' },
    { ...gmail, email: 'person@other.org@gmail.com' },
  ])
    await assert.rejects(verify(changes), { status: 403 })
  delete process.env.GOOGLE_WORKSPACE_DOMAINS
  assert.equal((await verify({ hd: 'other.org' })).sub, profile.sub)
  assert.equal((await verify(gmail)).sub, profile.sub)
  delete process.env.GOOGLE_ALLOW_PERSONAL
})
