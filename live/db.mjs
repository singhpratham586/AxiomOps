import postgres from 'postgres'
import { readFileSync } from 'node:fs'
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export class Fault extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export function check(ok, message, status) {
  if (!ok) throw new Fault(message, status)
}
export function field(value, label, max, min = 1) {
  check(
    typeof value === 'string' &&
      !value.includes('\0') &&
      value.trim().length >= min &&
      value.trim().length <= max,
    label + ' must contain ' + min + '–' + max + ' characters.'
  )
  return value.trim()
}
export const uuid = (value) =>
  typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value)
export const digest = (value) => createHash('sha256').update(value).digest('hex')
export const token = () => randomBytes(32).toString('base64url')
function key() {
  check(/^[0-9a-f]{64}$/i.test(process.env.AXIOM_KEY || ''), 'Missing encryption configuration.', 503)
  return Buffer.from(process.env.AXIOM_KEY, 'hex')
}
export function protect(value, scope) {
  if (!value) return null
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), nonce)
  cipher.setAAD(Buffer.from(scope))
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString('base64url')
}
export function reveal(value, scope) {
  if (!value) return undefined
  const b = Buffer.from(value, 'base64url')
  const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12))
  d.setAAD(Buffer.from(scope))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
}
let pool
export function database() {
  if (pool) return pool
  const uri = process.env.DATABASE_URL
  check(uri, 'Database is not configured.', 503)
  const { hostname, search } = new URL(uri)
  check(!search, 'Use a database URL without query parameters.', 503)
  const ssl =
    hostname.endsWith('.supabase.com') || hostname.endsWith('.supabase.co')
      ? { ca: readFileSync(new URL('./supabase-ca.crt', import.meta.url)), rejectUnauthorized: true }
      : ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
        ? false
        : { rejectUnauthorized: true }
  pool = postgres(uri, {
    ssl,
    prepare: false,
    max: 3,
    idle_timeout: 12,
    connect_timeout: 8,
    max_lifetime: 300,
    onnotice: () => {},
  })
  return pool
}
export async function limit(sql, scope, max, seconds) {
  const key = digest(scope)
  const [row] =
    await sql`insert into ops.quota as q(key,hits,expires) values(${key},1,now()+${seconds}*interval '1 second')
    on conflict(key) do update set hits = case when q.expires <= now() then 1 else q.hits+1 end,
      expires=case when q.expires <= now() then excluded.expires else q.expires end returning hits`
  check(row.hits <= max, 'Rate limit reached. Try again later.', 429)
  if (Math.random() < 0.015) {
    await sql`delete from ops.quota where expires<now()`
    await sql`delete from ops.sessions where expires<now()`
  }
}
export async function audit(tx, workspace, actor, event, detail = '', incident = null) {
  await tx`insert into ops.audit(workspace,actor,event,detail,incident_id) values(${workspace},${actor},${event},${detail},${incident})`
}
export async function makeWorkspace(tx, user, name) {
  const [w] = await tx`insert into ops.workspaces(name) values(${name}) returning id`
  await tx`insert into ops.members(workspace,account,role) values(${w.id},${user.id},'Owner')`
  await audit(tx, w.id, '@' + user.username, 'Workspace created', name)
  return w.id
}
export async function snapshot(sql, user, workspaceId) {
  if (workspaceId) check(uuid(workspaceId), 'Invalid workspace.', 403)
  const [s] = await sql`with mine as (
    select w.id,w.name,w.require_second as "requireSecond",w.created_at,m.role
    from ops.workspaces w join ops.members m on w.id=m.workspace where m.account=${user.id}
  ), current_ws as (
    select * from mine where (${workspaceId || null}::uuid is null or id=${workspaceId || null}::uuid)
    order by (role='Owner') desc, created_at limit 1
  )
  select to_jsonb(w) - 'created_at' as workspace,
    (select jsonb_agg(to_jsonb(t)-'created_at' order by t.created_at) from mine t) as workspaces,
    (select jsonb_agg(jsonb_build_object('name',u.name,'id',u.id,'username',u.username,'role',m.role) order by u.username)
      from ops.members m join ops.users u on m.account=u.id where m.workspace=w.id) as members,
    (select jsonb_agg((i.body - 'embedding') || jsonb_build_object('id',i.id,'version',i.version,'createdAt',i.created_at,'updatedAt',i.updated_at) order by i.updated_at desc,i.id)
      from ops.incidents i where i.workspace=w.id) as incidents,
    (select jsonb_agg(jsonb_build_object('id',c.id,'type',c.type,'target',c.target,'lastSync',c.last_sync,'count',c.count) order by c.target)
      from ops.connectors c where c.workspace=w.id) as connectors,
    (select jsonb_agg(a order by a.id desc) from (select id,at,actor,event,detail,incident_id as "incidentId" from ops.audit where workspace=w.id order by id desc limit 300) a) as audit
    from current_ws w`
  check(s, 'This workspace is unavailable to this account.', 403)
  return { ...s, user, incidents: s.incidents || [], connectors: s.connectors || [], audit: s.audit || [] }
}
