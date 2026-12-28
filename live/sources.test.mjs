import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeSource, parseCSV, pull } from './sources.mjs'

const github = { type: 'github', target: 'octocat/hello-world' }
const feed = (target) => ({ type: 'statuspage', target })
const token = 'github_pat_' + 'a'.repeat(24)

test('target and credential checks run before any outbound request', async () => {
  let calls = 0
  for (const source of [
    null,
    { type: 'custom', target: 'example.com' },
    { ...github, target: 'user/../hello' },
    { ...github, target: 'user/..' },
    { ...github, target: 'x/y?extra=value' },
    { ...github, target: 'https://github.com/user/repo' },
    { ...github, secret: token + '\r\nHeader: bad' },
    { ...feed('vercel'), secret: token },
    feed('constructor'),
    feed('other.example.com'),
  ]) {
    await assert.rejects(pull(source, { fetchImpl: () => calls++ }))
  }
  assert.equal(calls, 0)
  assert.deepEqual(normalizeSource({ ...github, target: ' Octocat/Hello-World ', secret: '' }), github)
  assert.deepEqual(normalizeSource(feed('GitHub')), feed('github'))
})

test('GitHub filters pull requests, bounds text and constructs trusted links', async () => {
  const result = await pull(
    { ...github, secret: token },
    {
      fetchImpl: async (url, options) => {
        const request = new URL(url)
        assert.equal(request.origin, 'https://api.github.com')
        assert.equal(request.pathname, '/repos/octocat/hello-world/issues')
        assert.equal(request.searchParams.get('state'), 'open')
        assert.equal(request.searchParams.get('per_page'), '30')
        assert.equal(options.headers.Authorization, 'Bearer ' + token)
        assert.equal(options.redirect, 'error')
        assert.equal(options.method, 'GET')
        return Response.json([
          { pull_request: {} },
          { state: 'closed' },
          {
            number: 42,
            title: 'API\n outage',
            labels: [{ name: 'priority: critical' }],
            body: token + 'a'.repeat(2000),
            html_url: 'https://untrusted.example',
            created_at: '2026-01-01T00:00:00Z',
          },
          { number: 43, title: 'B'.repeat(1000), body: 'b'.repeat(2000), labels: ['low'] },
        ])
      },
    }
  )
  assert.equal(result.length, 2)
  assert.deepEqual(result[0], {
    externalId: 'github:octocat/hello-world#42',
    title: 'API outage',
    severity: 'Critical',
    description: '[redacted]',
    url: 'https://github.com/octocat/hello-world/issues/42',
    occurredAt: '2026-01-01T00:00:00.000Z',
  })
  assert.equal(result[1].title.length, 160)
  assert.equal(result[1].description.length, 1200)
  assert.equal(result[1].severity, 'Low')
})

test('status feeds only include active incidents and strip unexpected fields', async () => {
  for (const service of ['github', 'vercel', 'cloudflare', 'openai']) {
    const items = await pull(feed(service), {
      fetchImpl: async (url, { headers, redirect }) => {
        assert(!headers.Authorization)
        assert.equal(redirect, 'error')
        if (service === 'openai') assert.equal(url, 'https://status.openai.com/api/v2/incidents.json')
        else assert(url.endsWith('/api/v2/incidents/unresolved.json'))
        return Response.json({
          incidents: [
            { status: 'resolved' },
            { status: 'postmortem' },
            { status: 'identified', resolved_at: '2026-04-01T00:00:00Z' },
            {
              status: 'investigating',
              impact: 'major',
              id: 'abc',
              name: 'Degraded performance',
              shortlink: 'https://untrusted.example',
              incident_updates: [{ body: 'Investigating.' }],
            },
          ],
        })
      },
    })
    assert.equal(items.length, 1)
    assert.equal(items[0].severity, 'High')
    assert.equal(items[0].description, service + ' · investigating · Investigating.')
    assert.equal(items[0].externalId, 'status:' + service + ':abc')
    assert(!JSON.stringify(items).includes('untrusted'))
  }
})

test('transport failures do not echo remote content, credentials or oversized response bodies', async () => {
  const run = (fetchImpl) => pull({ ...github, secret: token }, { fetchImpl })
  await assert.rejects(
    run(() => {
      throw Error(token)
    }),
    /^Error: The provider could not be reached\./
  )
  await assert.rejects(
    run(() => new Response(token, { status: 403 })),
    /^Error: Source unavailable\./
  )
  await assert.rejects(
    run(() => new Response(token, { status: 429 })),
    /rate limit/
  )
  await assert.rejects(
    run(() => Response.redirect('https://example.com')),
    /did not accept/
  )
  await assert.rejects(
    run(() => new Response('x'.repeat(4 * 1024 * 1024))),
    /too large/
  )
  await assert.rejects(
    run(() => new Response(token)),
    /unexpected incident data/
  )
  await assert.rejects(
    run(() => Response.json({ message: token })),
    /unexpected incident data/
  )
  await assert.rejects(
    run(() => Response.json([{ number: 1, title: {} }])),
    /unexpected incident data/
  )
})

test('CSV accepts BOM, quoted commas, quotes, CRLF, multiline descriptions and stable IDs', () => {
  const items = parseCSV(
    '\uFEFFTitle,description,Severity,externalId\r\n"Outage, API","""West"" is\r\ndown",hIGH,ABC-9\r\nWest restored,,,\r\n'
  )
  assert.deepEqual(items[0], {
    title: 'Outage, API',
    description: '"West" is down',
    severity: 'High',
    externalId: 'csv:id:ABC-9',
  })
  assert.equal(items[1].severity, 'Medium')
  assert.equal(items[1].externalId, parseCSV('title\nWest restored')[0].externalId)
  assert.equal(parseCSV('title\n' + Array.from({ length: 100 }, (_, i) => 'Row ' + i).join('\n')).length, 100)
})

test('CSV rejects malformed rows, unrecognized headers, duplicates and oversized files atomically', () => {
  for (const text of [
    '',
    'price\n3',
    'title,title\nx,y',
    'title,owner\nx,y',
    'title\n""',
    'title\nValid\n""',
    'title\n"unclosed',
    'title\n"extra"text',
    'title\nx,y',
    'title,severity\nx,major',
    'title\na\na',
    'title,externalId\noutage,x\nrecovery,x',
    'title\n' + 'x'.repeat(161),
    'title\n' + 'a\n'.repeat(101),
    'title\n' + 'x'.repeat(131072),
  ])
    assert.throws(() => parseCSV(text))
})

// Manual opt-in only. No credentials, connector writes or private repo data.
if (process.env.AXIOM_TEST_SOURCES === '1') {
  for (const source of [github, ...['github', 'openai', 'cloudflare', 'vercel'].map(feed)]) {
    test('public read ' + source.type + ' ' + source.target, async () => {
      const items = await pull(source)
      assert(Array.isArray(items) && items.length <= 30)
      console.log(source.target, items.length, 'records read')
    })
  }
}
