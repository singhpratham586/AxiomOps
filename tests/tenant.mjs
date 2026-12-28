// Explicit integration run only. Creates two disposable accounts and real records.
// Set BASE_URL to an AxiomOps installation you control. Retain the two cleanup IDs.
import { randomBytes } from 'node:crypto'

class CheckFailed extends Error {}
function check(condition, message) {
  if (!condition) throw new CheckFailed(message)
}

function originOf(value) {
  check(URL.canParse(value), 'Set BASE_URL to the AxiomOps origin.')
  const url = new URL(value)
  check(
    (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))) &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash,
    'BASE_URL must be an HTTPS origin or a local HTTP origin.'
  )
  return url.origin
}

let stage = 'configuration'
async function post(url, body, headers, expected) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify(body),
  })
  const valid = expected ? expected.includes(response.status) : response.ok
  check(valid, 'Unexpected HTTP ' + response.status + ', expected ' + (expected?.join('/') || '2xx'))
  return response
}

function account(origin, label) {
  const username = 'qa_' + randomBytes(10).toString('hex')
  const password = randomBytes(14).toString('base64url').slice(0, 18) + 'Aa9!'
  let cookie = ''
  let initial
  async function request(action, params = {}, expected, session = cookie) {
    stage = label + ' ' + action
    const headers = { Origin: origin, ...(session && { Cookie: session }) }
    const response = await post(origin + '/api/ops', { action, ...params }, headers, expected)
    if (!response.ok || action === 'logout') {
      await response.body?.cancel()
      return
    }
    const data = await response.json()
    if (action === 'register' || action === 'login') {
      if (action === 'register') {
        initial = data.workspace?.id
        check(typeof initial === 'string' && /^[0-9a-f-]{36}$/i.test(initial), 'Missing initial workspace ID')
        console.log(JSON.stringify({ username, workspaceId: initial }))
      }
      cookie = response.headers
        .getSetCookie()
        .map((s) => s.split(';')[0])
        .join('; ')
      check(cookie, 'Missing session cookie')
      check(
        data.user?.username === username && data.workspace?.id === initial,
        'Unexpected account or workspace'
      )
    }
    return data
  }
  async function register() {
    const data = await request('register', { username, name: 'QA ' + label, password })
    check(typeof data.recoveryCode === 'string' && data.recoveryCode.length > 0, 'Missing recovery code')
    check(data.incidents?.length === 0 && data.connectors?.length === 0, 'New account has seeded records')
    check(data.workspaces?.length === 1 && data.workspace.role === 'Owner', 'Expected one owned workspace')
    return initial
  }
  async function logout() {
    const old = cookie
    await request('logout')
    cookie = ''
    await request('state', {}, [401], old)
  }
  return {
    username,
    request,
    register,
    logout,
    login: () => request('login', { username, password }),
    cleanup: async () => {
      if (cookie) await request('logout')
    },
  }
}

function ref(item) {
  check(item?.id && Number.isInteger(item.version), 'Missing incident version')
  return { id: item.id, version: item.version }
}

async function testTeam(owner, peer, workspaceId) {
  const other = { username: peer.username }
  const incident = {
    title: 'QA queue is stalled',
    description: 'The isolated test queue has pending messages and no active worker.',
    severity: 'High',
  }
  await peer.request('state', { workspaceId }, [403])
  await owner.request('member', { workspaceId, ...other, role: 'Viewer' })
  const viewer = await peer.request('state', { workspaceId })
  check(
    viewer.workspace.role === 'Viewer' && viewer.workspace.id === workspaceId,
    'Viewer membership missing'
  )
  await peer.request('create', { workspaceId, ...incident }, [403])
  await owner.request('member', { workspaceId, ...other, role: 'Operator' })
  const policy = await owner.request('policy', { workspaceId, requireSecond: true })
  check(policy.workspace.requireSecond === true, 'Second reviewer policy was not persisted')
  const created = await owner.request('create', { workspaceId, ...incident })
  check(
    created.incidents.length === 1 && created.incidents[0].status === 'Open',
    'Unexpected incident count or state'
  )
  const proposed = await owner.request('propose', {
    workspaceId,
    ...ref(created.incidents[0]),
    cause: 'The test worker stopped before reading the queue.',
    plan: 'Restart the test worker and verify the isolated queue drains.',
  })
  const proposal = proposed.incidents[0]
  check(proposal.status === 'Awaiting approval', 'Proposal did not reach approval')
  const decision = { workspaceId, ...ref(proposal) }
  await owner.request('approve', decision, [403])
  const approved = await peer.request('approve', decision)
  check(
    approved.workspace.role === 'Operator' && approved.incidents[0]?.status === 'Approved',
    'Peer approval missing'
  )
  await peer.request('reject', decision, [409])
  const completed = await owner.request('resolve', {
    workspaceId,
    ...ref(approved.incidents[0]),
    resolution: 'QA verification complete. The isolated queue is empty.',
  })
  check(completed.incidents[0]?.status === 'Resolved', 'Resolution was not saved')
  check(completed.audit?.length > created.audit.length, 'No audit records for review or resolution')
  const persisted = await peer.request('state', { workspaceId })
  check(persisted.incidents[0]?.status === 'Resolved', 'Resolution missing for another member')
  await owner.request('removeMember', { workspaceId, ...other })
  await peer.request('state', { workspaceId }, [403])
}

async function testImports(origin, owner, workspaceId) {
  const csv = {
    workspaceId,
    text: 'title,description,severity,externalId\nQA import,CSV reading,Low,qa-file-1',
  }
  await owner.request('csv', csv)
  const repeated = await owner.request('csv', csv)
  check(
    repeated.incidents.length === 2 && repeated.incidents.some((i) => i.title === 'QA import'),
    'CSV deduplication failed'
  )
  const connected = await owner.request('connect', { workspaceId, type: 'webhook', target: 'QA intake' })
  const connector = connected.connectors.find((c) => c.type === 'webhook' && c.target === 'QA intake')
  check(connector?.id && connected.webhook?.token && connected.webhook.url, 'No webhook credentials returned')
  const endpoint = new URL(connected.webhook.url, origin)
  check(endpoint.origin === origin && !endpoint.username && !endpoint.password, 'Webhook must be same origin')
  const event = {
    externalId: 'qa-inbound-1',
    title: 'QA webhook',
    description: 'Isolated webhook verification',
    severity: 'High',
  }
  async function send(body, expected) {
    stage = expected ? 'revoked webhook' : 'webhook ingestion'
    const response = await post(
      endpoint,
      body,
      { Authorization: 'Bearer ' + connected.webhook.token },
      expected
    )
    await response.body?.cancel()
  }
  await send(event)
  await send(event)
  const saved = await owner.request('state', { workspaceId })
  check(
    saved.incidents.length === 3 && saved.incidents.some((i) => i.title === event.title),
    'Webhook deduplication failed'
  )
  check(!JSON.stringify(saved).includes(connected.webhook.token), 'Workspace state leaks the webhook token')
  await owner.request('disconnect', { workspaceId, id: connector.id })
  await send({ ...event, externalId: 'qa-inbound-revoked' }, [401, 403, 404, 410])
}

async function run() {
  const origin = originOf(process.env.BASE_URL)
  const owner = account(origin, 'Owner')
  const peer = account(origin, 'Peer')
  try {
    await owner.request('state', {}, [401])
    const workspaceId = await owner.register()
    const peerId = await peer.register()
    check(workspaceId !== peerId, 'Registrations unexpectedly shared an initial workspace')
    await testTeam(owner, peer, workspaceId)
    await testImports(origin, owner, workspaceId)
    await owner.logout()
    const restored = await owner.login()
    check(
      restored.incidents.length === 3 && restored.connectors.length === 0,
      'State did not survive a new login'
    )
    check(
      restored.incidents.some((i) => i.status === 'Resolved'),
      'Resolved case missing after login'
    )
    const isolated = await peer.request('state', { workspaceId: peerId })
    check(
      isolated.incidents.length === 0 && isolated.workspaces.length === 1,
      'Records or membership leaked across workspaces'
    )
    await owner.logout()
    await peer.logout()
  } finally {
    const lastStage = stage
    await Promise.allSettled([owner.cleanup(), peer.cleanup()])
    stage = lastStage
  }
}

run().catch((err) => {
  // Never log remote response bodies, credentials, cookies or webhook URLs.
  console.error(stage, err instanceof CheckFailed ? err.message : 'Request or response failed')
  process.exitCode = 1
})
