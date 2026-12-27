import { randomUUID } from 'node:crypto'
import { Database } from './database.mjs'
import { scenarios, domains, categoriesFor, fixtures, diagnose, normalize, encode } from './scenarios.mjs'
import { snapshot } from './snapshot.mjs'

export const roles = ['Operations Manager', 'Administrator', 'Analyst', 'Approver', 'Auditor', 'Viewer']
export const workflowSteps = [
  'Receive event',
  'Check severity',
  'Read systems',
  'Correlate evidence',
  'Validate policy',
  'Request approval',
  'Execute',
  'Verify',
  'Notify owner',
]
const required = workflowSteps.filter((step) => !['Check severity', 'Notify owner'].includes(step))
const operations = ['create', 'detect', 'investigate', 'assign', 'sync', 'run']
const decisions = ['approve', 'reject', 'request']
const active = ['Open', 'Blocked', 'Rejected']
const levels = ['Critical', 'High', 'Medium', 'Low']
const minute = 60_000
export const tick = 1150
const auto = 'AxiomOps'

export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function ensure(condition, message, code = 400) {
  if (!condition) throw new Problem(code, message)
}
function text(value, name, length) {
  ensure(
    typeof value === 'string' && value.trim() && value.length <= length,
    name + ' must be between 1 and ' + length + ' characters.'
  )
  return value.trim()
}
function amount(value) {
  ensure(
    Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000,
    'Enter a whole dollar amount from $0 to $100,000,000.'
  )
  return value
}
const json = JSON.stringify
const infer = (summary, categories) => {
  const tests = [
    /duplicate.*pay/i,
    /reconcil|settlement/i,
    /sync|import/i,
    /inventory|stock count/i,
    /missing.*purchase|missing.*po\b/i,
    /purchase.*mismatch/i,
    /shortage/i,
  ]
  const matches = [
    'Duplicate payment',
    'Payment reconciliation',
    'Sync failure',
    'Inventory mismatch',
    'Missing purchase order',
    'Purchase order mismatch',
    'Material shortage',
  ]
  const match = matches[tests.findIndex((test) => test.test(summary))]
  return categories.includes(match) ? match : categories[0]
}

// Synchronous, short SQLite transactions serialize writers. Persisted run and
// step numbers allow a later poll to resume a partially observed investigation.
export class Engine extends Database {
  constructor(path = ':memory:', clock = Date.now, seed = true) {
    super(path)
    this.clock = clock
    if (!seed) return
    this.transaction(() => {
      if (!this.get('SELECT id FROM tenants LIMIT 1')) {
        this.deploy('retail', 'Northstar Retail', 'Retail', 25_000, this.clock())
        this.deploy('manufacturing', 'Atlas Industries', 'Manufacturing', 50_000, this.clock())
      }
    })
  }
  session(token) {
    const now = this.clock()
    const existing = token && this.get('SELECT * FROM sessions WHERE id=? AND expires>?', token, now)
    if (existing) return existing
    this.run('DELETE FROM sessions WHERE expires<=?', now)
    const id = randomUUID()
    this.run('INSERT INTO sessions VALUES (?,?,?)', id, roles[0], now + 720 * minute)
    return { id, role: roles[0], fresh: true }
  }
  tenant(id) {
    const tenant = this.get('SELECT * FROM tenants WHERE id=?', text(id, 'Workspace', 64))
    ensure(tenant, 'Workspace not found.', 404)
    return tenant
  }
  incident(tenant, id) {
    const row = this.get('SELECT * FROM incidents WHERE tenant=? AND id=?', tenant, text(id, 'Incident', 32))
    ensure(row, 'Incident not found in this workspace.', 404)
    return row
  }
  audit(tenant, incident, actor, action, detail, at) {
    this.run(
      'INSERT INTO audit (tenant,incident,run,actor,action,detail,at) VALUES (?,?,?,?,?,?,?)',
      tenant,
      incident?.id ?? null,
      incident?.run ?? 0,
      actor,
      action,
      detail,
      at
    )
  }
  deploy(id, name, domain, limit, now) {
    ensure(Object.hasOwn(domains, domain) && typeof domain === 'string', 'Select a supported domain.')
    ensure(!this.get('SELECT id FROM tenants WHERE name=?', name), 'Workspace name is already in use.', 409)
    const total = this.get('SELECT count(*) n FROM tenants').n
    ensure(total < 20, 'The demo supports up to 20 workspaces.', 409)
    const categories = categoriesFor(domain)
    const base = (total + 1) * 1000 + 42
    this.run('INSERT INTO tenants VALUES (?,?,?,?,?,?)', id, name, domain, 100_000_000, base - 14, 0)
    for (const [key, label, type] of domains[domain])
      this.run(
        'INSERT INTO connectors (tenant,id,name,type,synced) VALUES (?,?,?,?,?)',
        id,
        key,
        label,
        type,
        now - key.length * 19_000
      )
    for (const [i, category] of categories.entries())
      this.run(
        'INSERT INTO workflows VALUES (?,?,?,?,?,?,?)',
        id,
        'WF-0' + (i + 1),
        1,
        category + ' response',
        category,
        json([...required, 'Notify owner']),
        1
      )
    // Bootstrap the demo history through exactly the same investigation and
    // verification path as interactive incidents. Times are synthetic.
    const ages = [9120, 8250, 7270, 6090, 5580, 5475, 3760, 3280, 1570, 840, 175, 83, 45, 19]
    for (let i = 0; i < ages.length; i++) {
      const age = ages[i],
        at = now - age * minute
      const category = categories[(ages.length - 1 - i) % categories.length]
      const item = this.create(
        id,
        {
          category,
          severity: i === 13 ? 'Critical' : levels[(i + 2) % 4],
          impact: [2300, 450, 7860, 1200, 3280, 920, 460, 2700, 430, 5600, 1520, 6890, 360, 4800][i],
          variant: i % 3 === 0 ? 'alternate' : 'standard',
        },
        at,
        'Event monitor'
      )
      if (i > 10) continue
      const began = i >= 9 ? now - (13 - i) * minute : at + (i + 2) * minute
      this.start(item, 'Analyst', began)
      this.advance(this.incident(id, item.id), began + 15_000)
      if (i < 9) {
        const ready = this.incident(id, item.id)
        this.approve(ready, JSON.parse(ready.proposal).proposalId, roles[0], began + (11 + i * 2) * minute)
      }
    }
    this.run('UPDATE tenants SET amount_limit=? WHERE id=?', limit, id)
    this.audit(
      id,
      null,
      auto,
      'Workspace activated',
      'Local ' + domain.toLowerCase() + ' simulation initialized.',
      now
    )
  }
  create(tenant, body, now, actor) {
    const domain = this.tenant(tenant).domain
    const categories = categoriesFor(domain)
    const category = body.category ?? infer([body.title, body.description].join(' '), categories)
    ensure(categories.includes(category), 'This incident category is unavailable in the workspace.')
    const variant = body.variant ?? 'standard'
    ensure(
      ['standard', 'alternate', 'conflict', 'incomplete'].includes(variant),
      'Invalid simulation scenario.'
    )
    const template = scenarios[category]
    const severity = body.severity ?? 'Medium'
    ensure(levels.includes(severity), 'Select a severity.')
    const n = this.get(
      'UPDATE tenants SET sequence=sequence+1 WHERE id=? RETURNING sequence',
      tenant
    ).sequence
    const id = 'INC-' + n
    this.run(
      `INSERT INTO incidents (tenant,id,title,description,category,severity,impact,created,updated)
      VALUES (?,?,?,?,?,?,?,?,?)`,
      tenant,
      id,
      text(body.title ?? template.title, 'Title', 180),
      text(body.description || template.description, 'Description', 3000),
      category,
      severity,
      amount(body.impact ?? 0),
      now,
      now
    )
    for (const r of fixtures(category, n + 7800, variant))
      this.run(
        'INSERT INTO records VALUES (?,?,?,?,?,?,?)',
        tenant,
        id,
        r.id,
        r.connector,
        r.type,
        r.record,
        json(r.fields)
      )
    const item = this.incident(tenant, id)
    this.audit(
      tenant,
      item,
      actor,
      actor === 'Event monitor' ? 'Incident detected' : 'Incident created',
      category + ' · ' + severity,
      now
    )
    return item
  }
  detect(tenant, now) {
    const { domain, sequence } = this.tenant(tenant)
    const categories = categoriesFor(domain)
    return this.create(
      tenant,
      {
        category: categories[(sequence + 1) % categories.length],
        impact: 200 * (1 + (sequence % 30)),
        severity: levels[sequence % 3],
      },
      now,
      'Event monitor'
    )
  }
  records(item) {
    return this.all(
      `SELECT r.*, c.name AS source, c.online FROM records r
      JOIN connectors c ON c.id=r.connector AND c.tenant=r.tenant
      WHERE r.tenant=? AND r.incident=? ORDER BY r.id`,
      item.tenant,
      item.id
    ).map((r) => ({ ...r, fields: JSON.parse(r.fields) }))
  }
  evidence(item) {
    return this.all(
      `SELECT e.id,e.fields,e.retrieved,r.ref AS record,c.name AS source
      FROM evidence e JOIN records r ON (e.tenant,e.incident,e.id)=(r.tenant,r.incident,r.id)
      JOIN connectors c ON c.tenant=r.tenant AND c.id=r.connector
      WHERE e.tenant=? AND e.incident=? AND e.run=? ORDER BY e.id`,
      item.tenant,
      item.id,
      item.run
    ).map((r) => ({ ...r, fields: JSON.parse(r.fields) }))
  }
  start(item, actor, now, workflow = null) {
    ensure(active.includes(item.status), 'This incident is not available for investigation.', 409)
    const { tenant, id } = item
    this.run(
      `UPDATE incidents SET status='Investigating', run=run+1, step=0, started=?, updated=?,
      workflow=?, proposal=NULL, limitation=NULL WHERE tenant=? AND id=?`,
      now,
      now,
      workflow ? json(workflow) : null,
      tenant,
      id
    )
    this.audit(
      tenant,
      { ...item, run: item.run + 1 },
      actor,
      'Investigation started',
      workflow
        ? workflow.name + ' · v' + workflow.version
        : 'Read linked source records for ' + item.category.toLowerCase() + '.',
      now
    )
  }
  block(item, reason, now) {
    this.run(
      "UPDATE incidents SET status='Blocked',limitation=?,updated=?,proposal=NULL WHERE tenant=? AND id=?",
      reason,
      now,
      item.tenant,
      item.id
    )
    this.audit(item.tenant, item, auto, 'Investigation blocked', reason, now)
  }
  advance(item, now) {
    const { tenant, id, started, run } = item
    const rows = this.records(item)
    const due = Math.floor((now - started) / tick)
    for (let i = item.step; i < Math.min(due, rows.length + 2); i++) {
      const at = started + (i + 1) * tick
      const row = rows[i]
      if (row) {
        if (!row.online) return this.block(item, row.source + ' is offline. Reconnect and retry.', at)
        this.run('INSERT INTO evidence VALUES (?,?,?,?,?,?)', tenant, id, run, row.id, json(row.fields), at)
        this.audit(tenant, item, auto, 'Read ' + row.source, row.ref + ' · ' + row.id, at)
      } else {
        const evidence = this.evidence(item)
        const { cause, limitation } = diagnose(item.category, evidence)
        if (!cause) return this.block(item, limitation + '. Review the linked records.', at)
        if (i === rows.length) this.audit(tenant, item, auto, 'Evidence correlated', cause.title, at)
        else {
          const target = rows.find((r) => r.connector === cause.system)
          const proposal = {
            proposalId: randomUUID(),
            title: cause.action,
            system: target.source,
            risk: item.impact > 10000 ? 'High' : item.impact > 1000 ? 'Medium' : 'Low',
            expiresAt: new Date(at + 30 * minute).toISOString(),
          }
          const validation = this.validate(item, proposal, rows, at)
          this.run(
            "UPDATE incidents SET status='Awaiting approval',proposal=? WHERE tenant=? AND id=?",
            json(proposal),
            tenant,
            id
          )
          this.audit(tenant, item, auto, 'Action proposed', cause.action, at)
          this.audit(tenant, item, auto, 'Policy checked', validation.policy, at)
        }
      }
      this.run('UPDATE incidents SET step=?,updated=? WHERE tenant=? AND id=?', i + 1, at, tenant, id)
    }
  }
  validate(item, proposal, rows, now) {
    const limit = this.tenant(item.tenant).amount_limit
    const evidence = this.evidence(item)
    const matches =
      rows.length === evidence.length &&
      rows.every((r, i) => r.id === evidence[i].id && json(r.fields) === json(evidence[i].fields))
    const cause = diagnose(item.category, evidence).cause
    const issue =
      now >= Date.parse(proposal.expiresAt)
        ? 'Approval expired. Request a new investigation.'
        : rows.some((r) => !r.online)
          ? 'A linked connector is offline.'
          : !matches || !cause || cause.action !== proposal.title
            ? 'Source data or proposed action changed.'
            : item.impact > limit
              ? 'Impact exceeds the $' + limit.toLocaleString('en-US') + ' policy limit.'
              : ''
    return { allowed: !issue, policy: issue || 'Within policy limit. Human approval required.' }
  }
  approve(item, proposalId, actor, now) {
    const { id, tenant } = item
    ensure(
      ['Operations Manager', 'Administrator', 'Approver'].includes(actor),
      'Only an authorized approver may execute this proposal.',
      403
    )
    const proposal = JSON.parse(item.proposal)
    ensure(proposal && proposal.proposalId === proposalId, 'Proposal changed. Refresh before acting.', 409)
    if (
      item.status === 'Resolved' &&
      this.get('SELECT 1 FROM executions WHERE tenant=? AND incident=?', tenant, id)
    )
      return // identical approval retry is idempotent
    ensure(item.status === 'Awaiting approval', 'No active approval request.', 409)
    const rows = this.records(item)
    const validation = this.validate(item, proposal, rows, now)
    ensure(validation.allowed, validation.policy, 409)
    const { cause } = diagnose(item.category, this.evidence(item))
    const target = rows.find((row) => row.connector === cause.system)
    this.audit(tenant, item, actor, 'Action approved', proposal.title, now)
    const updated = { ...normalize(target.fields), [cause.field]: cause.value }
    this.run(
      'UPDATE records SET fields=? WHERE tenant=? AND incident=? AND id=?',
      json(encode(this.tenant(tenant).domain, updated)),
      tenant,
      id,
      target.id
    )
    const actual = this.records(item).find((row) => row.id === target.id)
    ensure(normalize(actual.fields)[cause.field] === cause.value, 'Outcome verification failed.', 409)
    this.run(
      'INSERT INTO executions VALUES (?,?,?,?,?,?,?)',
      tenant,
      id,
      item.run,
      actor,
      now,
      item.proposal,
      json(actual.fields)
    )
    this.run(
      "UPDATE incidents SET status='Resolved',resolved=?,updated=? WHERE tenant=? AND id=?",
      now,
      now,
      tenant,
      id
    )
    this.audit(tenant, item, auto, 'Action executed', proposal.system + ' · ' + target.ref, now)
    this.audit(
      tenant,
      item,
      auto,
      'Outcome verified',
      target.ref + ' · ' + cause.field + ' = ' + cause.value,
      now
    )
    if (item.workflow && JSON.parse(item.workflow).steps.includes('Notify owner'))
      this.audit(
        tenant,
        item,
        auto,
        'Owner notification',
        item.assignee + ' · ' + item.id + ' resolved.',
        now
      )
  }
  // Only the engine may progress steps. A UI refresh never approves an action.
  pump(tenant, now) {
    const workspace = this.tenant(tenant)
    if (workspace.next_event === 0)
      this.run('UPDATE tenants SET next_event=? WHERE id=?', now + 65_000, tenant)
    else if (workspace.next_event && now >= workspace.next_event) {
      this.detect(tenant, now)
      this.run('UPDATE tenants SET next_event=NULL WHERE id=?', tenant)
    }
    const pending = this.all("SELECT * FROM incidents WHERE tenant=? AND status='Investigating'", tenant)
    for (const item of pending) this.advance(item, now)
  }
  workflows(tenant) {
    return this.all(
      `SELECT * FROM workflows WHERE tenant=? AND (id,version) IN
      (SELECT id,max(version) FROM workflows WHERE tenant=? GROUP BY id) ORDER BY id`,
      tenant,
      tenant
    ).map(({ tenant, ...w }) => ({ ...w, published: Boolean(w.published), steps: JSON.parse(w.steps) }))
  }
  workflow(body, actor, now) {
    const { tenant, category, published, steps } = body
    const name = text(body.name, 'Name', 120)
    ensure(categoriesFor(this.tenant(tenant).domain).includes(category), 'Invalid workflow category.')
    ensure(
      typeof published === 'boolean' &&
        Array.isArray(steps) &&
        required.every((s) => steps.includes(s)) &&
        steps.every(
          (step, i) =>
            workflowSteps.includes(step) &&
            (!i || workflowSteps.indexOf(steps[i - 1]) < workflowSteps.indexOf(step))
        ),
      'Include every required step once and keep the execution order.'
    )
    const previous = this.workflows(tenant).find((w) => w.id === body.id)
    ensure(!body.id || previous, 'Workflow not found.', 404)
    ensure(!previous || previous.version === body.version, 'Workflow changed. Reload the editor.', 409)
    const id = previous?.id ?? 'WF-' + randomUUID().slice(0, 8)
    const version = (previous?.version ?? 0) + 1
    this.run(
      'INSERT INTO workflows VALUES (?,?,?,?,?,?,?)',
      tenant,
      id,
      version,
      name,
      category,
      json(steps),
      Number(published)
    )
    this.audit(
      tenant,
      null,
      actor,
      published ? 'Workflow published' : 'Workflow saved',
      id + ' · v' + version,
      now
    )
    return id
  }
  change(body, session, now) {
    const { tenant, action, id } = body
    const actor = session.role
    const mayAct =
      roles.slice(0, 2).includes(actor) ||
      (actor === 'Analyst' && operations.includes(action)) ||
      (actor === 'Approver' && decisions.includes(action))
    ensure(action === 'role' || mayAct, 'This role cannot perform that action.', 403)
    const result = { tenant }
    switch (action) {
      case 'role':
        ensure(roles.includes(body.role), 'Unknown demo role.')
        this.run('UPDATE sessions SET role=? WHERE id=?', body.role, session.id)
        this.audit(tenant, null, actor, 'Demo role changed', body.role, now)
        break
      case 'deploy':
        result.tenant = 'workspace-' + randomUUID().slice(0, 8)
        this.deploy(
          result.tenant,
          text(body.name, 'Name', 70),
          body.domain,
          amount(body.limit ?? 25_000),
          now
        )
        break
      case 'create':
        result.createdId = this.create(tenant, body, now, actor).id
        break
      case 'detect':
        result.createdId = this.detect(tenant, now).id
        break
      case 'workflow':
        result.createdId = this.workflow(body, actor, now)
        break
      case 'policy':
        this.run('UPDATE tenants SET amount_limit=? WHERE id=?', amount(body.limit), tenant)
        this.audit(
          tenant,
          null,
          actor,
          'Policy updated',
          'Impact limit set to $' + body.limit.toLocaleString('en-US'),
          now
        )
        break
      case 'sync':
      case 'toggle': {
        const c = this.get(
          'SELECT * FROM connectors WHERE tenant=? AND id=?',
          tenant,
          text(id, 'Connector', 32)
        )
        ensure(c, 'Connector not found.', 404)
        if (action === 'toggle') {
          this.run('UPDATE connectors SET online=1-online WHERE tenant=? AND id=?', tenant, id)
          this.audit(tenant, null, actor, c.online ? 'Connector disabled' : 'Connector enabled', c.name, now)
        } else {
          ensure(c.online, 'Connect the system before synchronizing.', 409)
          const rows = this.all('SELECT fields FROM records WHERE tenant=? AND connector=?', tenant, id)
          for (const row of rows) normalize(JSON.parse(row.fields))
          this.run('UPDATE connectors SET synced=? WHERE tenant=? AND id=?', now, tenant, id)
          this.audit(
            tenant,
            null,
            actor,
            'Sync verified',
            c.name + ' · ' + rows.length + ' local records read.',
            now
          )
        }
        break
      }
      case 'investigate':
      case 'run': {
        const item = this.incident(tenant, action === 'run' ? body.incidentId : id)
        const workflow = action === 'run' ? this.workflows(tenant).find((w) => w.id === id) : null
        if (action === 'run') {
          ensure(
            workflow?.published && item.category === workflow.category,
            'Select a matching published workflow.',
            409
          )
          ensure(
            !workflow.steps.includes('Check severity') || levels.slice(0, 2).includes(item.severity),
            'Workflow only accepts High or Critical incidents.',
            409
          )
        }
        this.start(item, actor, now, workflow)
        break
      }
      case 'assign': {
        const item = this.incident(tenant, id)
        const assignee = text(body.assignee, 'Assignee', 80)
        this.run(
          'UPDATE incidents SET assignee=?,updated=? WHERE tenant=? AND id=?',
          assignee,
          now,
          tenant,
          id
        )
        this.audit(tenant, item, actor, 'Owner changed', assignee, now)
        break
      }
      case 'approve':
        this.approve(this.incident(tenant, id), body.proposalId, actor, now)
        break
      case 'reject':
      case 'request': {
        const item = this.incident(tenant, id)
        ensure(
          item.status === 'Awaiting approval' && JSON.parse(item.proposal).proposalId === body.proposalId,
          'No matching approval request.',
          409
        )
        this.run(
          'UPDATE incidents SET status=?,proposal=NULL,updated=? WHERE tenant=? AND id=?',
          action === 'reject' ? 'Rejected' : 'Open',
          now,
          tenant,
          id
        )
        this.audit(
          tenant,
          item,
          actor,
          action === 'reject' ? 'Action rejected' : 'More evidence requested',
          JSON.parse(item.proposal).title,
          now
        )
        break
      }
      default:
        throw new Problem(400, 'Unknown action.')
    }
    return result
  }
  request(session, body, write = false) {
    const now = this.clock()
    const { tenant } = body
    return this.transaction(() => {
      const actor = this.get('SELECT id,role FROM sessions WHERE id=? AND expires>?', session.id, now)
      ensure(actor, 'Demo session expired.', 401)
      this.pump(tenant, now)
      let result = { tenant }
      if (write) {
        this.db.exec('SAVEPOINT operation')
        try {
          result = this.change(body, actor, now)
          this.db.exec('RELEASE operation')
        } catch (err) {
          if (!(err instanceof Problem)) throw err
          this.db.exec('ROLLBACK TO operation; RELEASE operation')
          const incident =
            typeof body.id === 'string' &&
            this.get('SELECT id,run FROM incidents WHERE tenant=? AND id=?', tenant, body.id)
          this.audit(tenant, incident || null, actor.role, 'Action denied', err.message, now)
          return err
        }
      }
      const role = body.action === 'role' && write ? body.role : actor.role
      return { ...snapshot(this, result.tenant, role, now), roles, workflowSteps, ...result }
    })
  }
}

