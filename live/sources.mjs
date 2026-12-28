import { createHash } from 'node:crypto'

// No user-controlled host or redirect. Only the fixed GitHub API gets a token.
const services = new Map([
  ['github', 'https://www.githubstatus.com'],
  ['cloudflare', 'https://www.cloudflarestatus.com'],
  ['openai', 'https://status.openai.com'],
  ['vercel', 'https://www.vercel-status.com'],
])
const levels = ['Critical', 'High', 'Medium', 'Low']
const maxResponse = 3 * 1024 * 1024
const malformed = 'The provider returned unexpected incident data. Try again later.'

function requireValue(condition, message = malformed) {
  if (!condition) throw new Error(message)
}

export function normalizeSource(input) {
  const { type, target, secret } = input || {}
  requireValue(typeof target === 'string' && target.length <= 200, 'Enter a source target.')
  const key = target.trim().toLowerCase()
  requireValue(secret == null || typeof secret === 'string', 'Invalid access token.')
  const token = secret?.trim()
  if (type === 'statuspage') {
    requireValue(services.has(key), 'Choose GitHub, Cloudflare, OpenAI or Vercel.')
    requireValue(!token, 'Status feeds do not require a token.')
    return { type, target: key }
  }
  requireValue(type === 'github', 'Choose a supported connector.')
  const [owner, repo, ...extra] = key.split('/')
  requireValue(
    extra.length === 0 &&
      /^[a-z0-9][a-z0-9-]{0,38}$/.test(owner) &&
      !owner.endsWith('-') &&
      repo &&
      /^[a-z0-9._-]{1,100}$/.test(repo) &&
      !/^\.+$/.test(repo),
    'Use the GitHub owner/repository name, for example facebook/react.'
  )
  if (token) {
    requireValue(
      /^(?:github_pat_|ghp_|ghs_|ghu_)[a-zA-Z0-9_]{16,480}$/.test(token),
      'Enter a GitHub token with Issues read permission or leave it empty for public repositories.'
    )
  }
  return { type, target: key, ...(token ? { secret: token } : {}) }
}

async function download(url, headers, fetchImpl) {
  let response, bytes
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { 'User-Agent': 'AxiomOps/1.0 (+https://axiomops.vercel.app)', ...headers },
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    })
  } catch {
    // A remote error string may contain headers, URL details or credentials.
    throw new Error('The provider could not be reached. Check the target and retry.')
  }
  if (!response.ok || response.redirected) {
    await response.body?.cancel().catch(() => {})
    if (
      response.status === 429 ||
      (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
    )
      throw new Error('Provider rate limit reached. Wait for the limit to reset before syncing.')
    if ([401, 403, 404].includes(response.status))
      throw new Error('Source unavailable. Check its name and read permissions.')
    throw new Error('The provider did not accept the request. Try again later.')
  }
  const tooLarge = 'Provider response too large to import safely.'
  if (Number(response.headers.get('content-length')) > maxResponse) {
    await response.body?.cancel().catch(() => {})
    throw new Error(tooLarge)
  }
  try {
    const chunks = []
    let length = 0
    for await (const chunk of response.body) {
      length += chunk.byteLength
      if (length > maxResponse) break
      chunks.push(chunk)
    }
    if (length <= maxResponse) bytes = Buffer.concat(chunks)
  } catch {
    throw new Error('The provider response was interrupted. Retry the sync.')
  }
  requireValue(bytes, tooLarge)
  try {
    return JSON.parse(bytes.toString('utf8'))
  } catch {
    throw new Error(malformed)
  }
}

function plain(value, max) {
  requireValue(typeof value === 'string')
  return value
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .replace(/\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{16,}/g, '[redacted]')
    .trim()
    .slice(0, max)
    .replace(/[\uD800-\uDBFF]$/, '')
}

function date(value) {
  if (!value) return {}
  requireValue(typeof value === 'string' && Number.isFinite(Date.parse(value)))
  return { occurredAt: new Date(value).toISOString() }
}

function issueLevel(labels) {
  if (!Array.isArray(labels)) return 'Medium'
  const tags = labels.map((l) => (typeof l === 'string' ? l : l?.name)).join(' ')
  if (/\b(critical|urgent|p0|sev0|blocker)\b/i.test(tags)) return 'Critical'
  if (/\b(high|p1|sev1)\b/i.test(tags)) return 'High'
  if (/\b(low|p3|p4|sev3|sev4)\b/i.test(tags)) return 'Low'
  return 'Medium'
}

async function github({ target, secret }, fetchImpl) {
  // This REST endpoint includes PRs. The 30-item window applies before filtering.
  const result = await download(
    'https://api.github.com/repos/' + target + '/issues?state=open&sort=updated&direction=desc&per_page=30',
    {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2026-03-10',
      ...(secret ? { Authorization: 'Bearer ' + secret } : {}),
    },
    fetchImpl
  )
  requireValue(Array.isArray(result))
  const issues = []
  for (const item of result.slice(0, 30)) {
    if (item?.pull_request || item?.state === 'closed') continue
    requireValue(Number.isSafeInteger(item?.number) && item.number > 0)
    const title = plain(item.title, 160)
    requireValue(title)
    const externalId = 'github:' + target + '#' + item.number
    issues.push({
      externalId:
        externalId.length > 128
          ? 'github:' + createHash('sha256').update(externalId).digest('hex')
          : externalId,
      title,
      description: plain(item.body ?? '', 1200) || 'Open issue #' + item.number + ' in ' + target + '.',
      severity: issueLevel(item.labels),
      url: 'https://github.com/' + target + '/issues/' + item.number,
      ...date(item.created_at),
    })
  }
  return issues
}

async function statuspage({ target }, fetchImpl) {
  const base = services.get(target)
  // OpenAI publishes its recent history at /incidents.json. Ignore closed reports.
  const path = target === 'openai' ? '/api/v2/incidents.json' : '/api/v2/incidents/unresolved.json'
  const result = await download(base + path, { Accept: 'application/json' }, fetchImpl)
  requireValue(Array.isArray(result?.incidents))
  const events = []
  for (const item of result.incidents) {
    requireValue(typeof item?.status === 'string')
    if (item.resolved_at || ['resolved', 'postmortem', 'completed'].includes(item.status)) continue
    requireValue(typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(item.id))
    const title = plain(item.name, 160)
    requireValue(title)
    const update = item.incident_updates?.[0]?.body ?? ''
    const severity = { critical: 'Critical', major: 'High', minor: 'Medium', none: 'Low' }
    events.push({
      externalId: 'status:' + target + ':' + item.id,
      title,
      description: plain([target, item.status, plain(update, 1200)].filter(Boolean).join(' · '), 1200),
      severity: Object.hasOwn(severity, item.impact) ? severity[item.impact] : 'Medium',
      url: base + '/incidents/' + item.id,
      ...date(item.started_at || item.created_at),
    })
    if (events.length === 30) break
  }
  return events
}

export async function pull(source, { fetchImpl = fetch } = {}) {
  const cleaned = normalizeSource(source)
  return cleaned.type === 'github' ? github(cleaned, fetchImpl) : statuspage(cleaned, fetchImpl)
}

// Comma-separated UTF-8, with doubled quotes and multiline quoted fields.
// Fail the entire file on malformed rows, so a retry cannot silently lose rows.
function rows(text) {
  const result = []
  let row = [],
    value = '',
    quoted = false,
    closed = false
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n'
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (quoted) {
      if (c !== '"') value += c
      else if (input[i + 1] === '"') {
        value += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (c === ',' || c === '\n') {
      row.push(value.trim())
      requireValue(row.length <= 4, 'CSV supports title, description, severity and externalId columns.')
      value = ''
      if (c === '\n') {
        if (closed || row.length > 1 || row[0]) result.push(row)
        requireValue(result.length <= 101, 'Import no more than 100 incidents per file.')
        row = []
      }
      closed = false
    } else if (closed) {
      requireValue(c === ' ' || c === '\t', 'Unexpected text after a quoted CSV field.')
    } else if (c === '"') {
      requireValue(value === '', 'Unexpected quote in CSV field.')
      quoted = true
    } else value += c
  }
  requireValue(!quoted, 'Unclosed quote in CSV file.')
  return result
}

export function parseCSV(text) {
  requireValue(
    typeof text === 'string' && Buffer.byteLength(text) <= 131072,
    'Upload a UTF-8 CSV up to 128 KiB.'
  )
  requireValue(!/[\0\uFFFD]/.test(text), 'Save the CSV as UTF-8 and try again.')
  const [head, ...data] = rows(text)
  requireValue(head && data.length, 'Include a header row and at least one incident.')
  const keys = head.map((key) => key.toLowerCase().replace(/[_ ]/g, ''))
  requireValue(
    new Set(keys).size === keys.length &&
      keys.includes('title') &&
      keys.every((key) => ['title', 'description', 'severity', 'externalid'].includes(key)),
    'CSV needs a title column. Optional columns are description, severity and externalId.'
  )
  const ids = new Set()
  return data.map((row, i) => {
    const label = 'CSV row ' + (i + 2) + ' '
    requireValue(row.length === keys.length, label + 'has the wrong number of fields.')
    const cell = (key) => row[keys.indexOf(key)] || ''
    const title = plain(cell('title'), 161)
    const description = plain(cell('description'), 1201)
    const severity = levels.find((s) => s.toLowerCase() === (cell('severity') || 'Medium').toLowerCase())
    requireValue(title && title.length <= 160, label + 'needs a title of 1 to 160 characters.')
    requireValue(description.length <= 1200, label + 'has a description over 1200 characters.')
    requireValue(severity, label + 'needs severity Critical, High, Medium or Low.')
    const key = cell('externalid')
    requireValue(!key || /^[a-zA-Z0-9._:/#-]{1,100}$/.test(key), label + 'has an invalid external ID.')
    const externalId = key
      ? 'csv:id:' + key
      : 'csv:hash:' +
        createHash('sha256')
          .update(JSON.stringify([title, description]))
          .digest('hex')
    requireValue(
      !ids.has(externalId),
      label + 'duplicates another incident. Give each row a unique externalId.'
    )
    ids.add(externalId)
    return { externalId, title, description, severity }
  })
}
