import { randomUUID } from 'node:crypto'
import {
  audit,
  check,
  digest,
  Fault,
  field,
  limit,
  makeWorkspace,
  protect,
  reveal,
  snapshot,
  token,
  uuid,
} from './db.mjs'
import { current } from './auth.mjs'
import { normalizeSource, parseCSV, pull } from './sources.mjs'
import { investigate } from './ai.mjs'

const ownerActions = ['member', 'removeMember', 'policy', 'connect', 'disconnect']
const open = ['Open', 'Rejected']
const stale = 'The incident changed. Refresh before trying again.'
const scope = (c) => [c.workspace, c.id, c.type, c.target].join(':')
const label = (c) =>
  ({ github: 'GitHub', webhook: 'Webhook', statuspage: 'Status' })[c.type] + ' · ' + c.target
async function sourceCall(fn) {
  try {
    return await fn()
  } catch (e) {
    throw new Fault(e.message, 422)
  }
}
function validate(item) {
  const title = field(item.title, 'Title', 160)
  const description = field(item.description ?? '', 'Description', 4000, 0)
  const severity = item.severity ?? 'Medium'
  check(['Low', 'Medium', 'High', 'Critical'].includes(severity), 'Select a valid severity.')
  return { title, description, severity }
}
async function membership(tx, w, user, action, lock = false) {
  check(uuid(w), 'Select a workspace.', 403)
  const [row] =
    await tx`select m.role,s.require_second,s.seq from ops.workspaces s join ops.members m on m.workspace=s.id
    where s.id=${w} and m.account=${user.id} ${lock ? tx`for update of s` : tx``}`
  check(
    row && row.role !== 'Viewer' && (!ownerActions.includes(action) || row.role === 'Owner'),
    'You do not have permission for this action.',
    403
  )
  return row
}
// Writes serialize on the workspace. Insert imported rows as one batch, allocating IDs
// only for previously unseen source references. Network reads happen outside the lock.
async function ingest(tx, w, actor, source, items, namespace) {
  if (!items.length) return []
  const rows = new Map()
  for (const item of items) {
    const body = { ...validate(item), source, status: 'Open', assignee: null }
    if (item.url) body.url = item.url
    if (item.externalId) body.externalId = field(item.externalId, 'External reference', 128)
    const dedup = body.externalId ? digest(JSON.stringify([namespace, body.externalId])) : null
    rows.set(dedup || randomUUID(), { dedup, body })
  }
  const created = await tx`with incoming as (
    select i.body,i.dedup from jsonb_to_recordset(${tx.json([...rows.values()])}::jsonb) as i(body jsonb,dedup text)
      where not exists (select from ops.incidents old where old.workspace=${w} and old.dedup=i.dedup)
  ), counter as (
    update ops.workspaces set seq=seq+(select count(*) from incoming) where id=${w} returning seq
  ), added as (
    insert into ops.incidents(workspace,id,body,dedup)
    select ${w}, 'INC-'||(counter.seq+1-row_number() over ()),body,dedup from incoming cross join counter
    returning id,body
  ) insert into ops.audit(workspace,actor,event,detail,incident_id)
    select ${w},${actor},'Incident opened',${source},id from added returning incident_id`
  const [stats] = await tx`select seq from ops.workspaces where id=${w}`
  check(
    stats.seq <= 500,
    'This workspace has reached the 500 incident limit. Create a separate workspace.',
    409
  )
  return created
}
async function readCase(tx, w, p) {
  const [row] =
    await tx`select body,version from ops.incidents where workspace=${w} and id=${field(p.id, 'Incident ID', 40)}`
  check(row, 'Incident not found.', 404)
  check(row.version === p.version, stale, 409)
  return row.body
}
async function changeCase(tx, w, user, p, workspace, ai) {
  const body = await readCase(tx, w, p)
  const { id, action } = p
  let event,
    detail = body.title
  if (action === 'assign') {
    check(body.status !== 'Resolved', 'Resolved incidents cannot be reassigned.', 409)
    if (p.assignee !== null) {
      check(uuid(p.assignee), 'Select an operator.')
      const [m] =
        await tx`select u.username from ops.members m join ops.users u on m.account=u.id where m.workspace=${w} and m.account=${p.assignee} and m.role<>'Viewer'`
      check(m, 'This operator is unavailable.', 409)
      detail = '@' + m.username
    } else detail = 'Unassigned'
    body.assignee = p.assignee
    event = 'Owner changed'
  } else if (action === 'note') {
    check(open.includes(body.status), 'Evidence is locked during approval.', 409)
    body.description = field(
      [body.description, field(p.text, 'Evidence', 1000)].filter(Boolean).join('\n\n'),
      'Combined evidence',
      4000
    )
    event = 'Evidence added'
  } else if (action === 'investigate' || action === 'propose') {
    check(open.includes(body.status), 'This incident is already under review.', 409)
    if (ai) body.embedding = ai.embedding
    else delete body.embedding
    delete body.reviewer
    body.findings = ai?.findings || {
      cause: field(p.cause, 'Cause', 500),
      plan: field(p.plan, 'Plan', 1400),
      evidence: [],
      model: p.origin === 'qwen' ? 'Qwen2.5 0.5B · operator reviewed' : 'Manual',
    }
    body.investigator = user.id
    body.status = 'Awaiting approval'
    event = 'Proposal submitted'
    detail = body.findings.model + ' · ' + body.findings.cause + ' · ' + body.findings.plan
  } else if (action === 'approve' || action === 'reject') {
    check(body.status === 'Awaiting approval', stale, 409)
    if (action === 'approve')
      check(
        !workspace.require_second || body.investigator !== user.id,
        'A different team member must approve this proposal.',
        403
      )
    body.status = action === 'approve' ? 'Approved' : 'Rejected'
    body.reviewer = user.id
    event = 'Proposal ' + body.status.toLowerCase()
  } else if (action === 'resolve') {
    check(body.status === 'Approved', 'Approval is required first.', 409)
    body.status = 'Resolved'
    body.resolution = field(p.resolution, 'Verified outcome', 1500)
    event = 'Resolution recorded'
    detail = body.resolution
  } else throw new Fault('Unknown action.', 404)
  const changed = await tx`update ops.incidents set version=version+1,body=${tx.json(body)},updated_at=now()
    where workspace=${w} and id=${id} and version=${p.version}`
  check(changed.count === 1, stale, 409)
  await audit(tx, w, '@' + user.username, event, detail, id)
}

export async function command(sql, user, session, p, origin) {
  const { workspaceId: w, action } = p
  const actor = '@' + user.username
  if (action === 'state') return snapshot(sql, user, w)
  await limit(sql, 'write:' + user.id, 90, 60)
  if (action === 'workspace') {
    await limit(sql, 'ws:' + user.id, 10, 86400)
    const id = await sql.begin((tx) => makeWorkspace(tx, user, field(p.name, 'Workspace name', 60, 2)))
    return snapshot(sql, user, id)
  }
  let entries, ai, source, webhook
  if (['investigate', 'sync', 'csv'].includes(action)) {
    await membership(sql, w, user, action)
    if (action === 'investigate') {
      check(p.consent === true, 'Please review and confirm the data sent for analysis.')
      const record = await readCase(sql, w, p)
      check(open.includes(record.status), stale, 409)
      await limit(sql, 'analysis:' + user.id, 10, 3600)
      await limit(sql, 'workspaceAnalysis:' + w, 40, 86400)
      const history = await sql`select id,body->>'embedding' as embedding from ops.incidents
        where workspace=${w} and body->>'status'='Resolved' and body ? 'embedding'
        order by updated_at desc limit 150`
      ai = await investigate(record, history)
    } else if (action === 'sync') {
      check(uuid(p.id), 'Invalid connector ID.')
      const [c] = await sql`select * from ops.connectors where workspace=${w} and id=${p.id}`
      check(c && c.type !== 'webhook', 'Select a pull connector.', 404)
      await limit(sql, 'sync:' + w, 30, 3600)
      source = c
      const secret = reveal(c.credential, scope(c))
      entries = await sourceCall(() => pull({ ...c, secret }))
    } else entries = await sourceCall(() => parseCSV(p.text))
  }
  await sql.begin(async (tx) => {
    // Lock before re-reading membership so a concurrent revocation cannot be missed.
    check(uuid(w), 'Invalid workspace.', 403)
    await tx`select id from ops.workspaces where id=${w} and exists(select 1 from ops.members where workspace=${w} and account=${user.id}) for update`
    await current(tx, session)
    const workspace = await membership(tx, w, user, action)
    if (action === 'policy') {
      check(typeof p.requireSecond === 'boolean', 'Invalid policy.')
      await tx`update ops.workspaces set require_second=${p.requireSecond} where id=${w}`
      await audit(
        tx,
        w,
        actor,
        'Policy updated',
        p.requireSecond ? 'Independent approval required' : 'Operators may review their own proposals'
      )
    } else if (['member', 'removeMember'].includes(action)) {
      const username = field(p.username, 'Username', 32, 3).toLowerCase()
      const [member] =
        await tx`select u.id,m.role from ops.users u left join ops.members m on m.account=u.id and m.workspace=${w} where u.username=${username}`
      check(member, 'No account found for this username.', 404)
      check(member.role !== 'Owner', 'Workspace ownership cannot be changed here.', 403)
      if (action === 'removeMember') {
        check(member.role, 'Not a member.', 404)
        await tx`delete from ops.members where workspace=${w} and account=${member.id}`
      } else {
        check(['Operator', 'Viewer'].includes(p.role), 'Invalid role.')
        await tx`insert into ops.members values(${w},${member.id},${p.role}) on conflict(workspace,account) do update set role=excluded.role`
      }
      if (action === 'removeMember' || p.role === 'Viewer') {
        await tx`update ops.incidents set body=body||'{"assignee":null}'::jsonb,version=version+1,updated_at=now()
          where workspace=${w} and body->>'assignee'=${member.id} and body->>'status'<>'Resolved'`
      }
      await audit(
        tx,
        w,
        actor,
        action === 'member' ? 'Member access granted' : 'Member removed',
        '@' + username + (action === 'member' ? ' · ' + p.role : '')
      )
    } else if (action === 'connect') {
      const hook = p.type === 'webhook'
      const c = hook
        ? { type: 'webhook', target: field(p.target, 'Webhook name', 80) }
        : await sourceCall(() => normalizeSource(p))
      const id = randomUUID()
      const secret = hook ? token() : null
      const enc = protect(c.secret, scope({ ...c, workspace: w, id }))
      const [counts] = await tx`select count(*) as n from ops.connectors where workspace=${w}`
      check(Number(counts.n) < 30, 'Connector limit reached.', 409)
      const added = await tx`insert into ops.connectors(id,workspace,type,target,credential,hook_digest)
        values(${id},${w},${c.type},${c.target},${enc},${secret ? digest(secret) : null}) on conflict do nothing`
      check(added.count, 'That source is already connected.', 409)
      if (hook) webhook = { url: origin + '/api/hooks', token: secret }
      await audit(tx, w, actor, 'Source connected', label(c))
    } else if (action === 'disconnect') {
      check(uuid(p.id), 'Invalid source.')
      const [c] =
        await tx`delete from ops.connectors where workspace=${w} and id=${p.id} returning type,target`
      check(c, 'Connector unavailable.', 404)
      await audit(tx, w, actor, 'Source disconnected', label(c))
    } else if (action === 'create') {
      await ingest(tx, w, actor, 'Manual', [validate(p)], 'manual')
    } else if (action === 'sync' || action === 'csv') {
      const name = source ? label(source) : 'CSV'
      const saved = await ingest(tx, w, actor, name, entries, name)
      if (source) {
        const changed =
          await tx`update ops.connectors set last_sync=now(),count=count+${saved.length} where id=${source.id} and workspace=${w}`
        check(changed.count, 'Source was disconnected. Import cancelled.', 409)
      }
      await audit(
        tx,
        w,
        actor,
        source ? 'Source synced' : 'CSV imported',
        name + ' · ' + saved.length + ' new of ' + entries.length + ' records'
      )
    } else await changeCase(tx, w, user, p, workspace, ai)
  })
  return { ...(await snapshot(sql, user, w)), webhook }
}

export async function receive(sql, auth, p) {
  check(/^Bearer [\w-]{43}$/.test(auth || ''), 'Webhook authorization required.', 401)
  const hash = digest(auth.slice(7))
  const [c] = await sql`select id,workspace,target,type from ops.connectors where hook_digest=${hash}`
  check(c, 'Webhook unavailable.', 401)
  await limit(sql, 'hook:' + c.id, 60, 60)
  const item = { ...validate(p), externalId: field(p.externalId, 'External reference', 128) }
  return sql.begin(async (tx) => {
    await tx`select id from ops.workspaces where id=${c.workspace} for update`
    const [valid] = await tx`select id from ops.connectors where id=${c.id} and hook_digest=${hash}`
    check(valid, 'Webhook revoked.', 401)
    const created = await ingest(tx, c.workspace, 'Webhook', label(c), [item], c.id)
    await tx`update ops.connectors set last_sync=now(),count=count+${created.length} where id=${c.id}`
    return { received: true, created: created.length === 1 }
  })
}
