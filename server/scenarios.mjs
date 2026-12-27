// The connectors are local fixture adapters. Only records actually retrieved by
// the investigator can contribute to a diagnosis. No external calls or LLM.
export const domains = {
  Retail: [
    ['orders', 'Shopify', 'Orders · REST'],
    ['inventory', 'SAP ERP', 'Inventory · REST'],
    ['warehouse', 'Snowflake', 'Warehouse · SQL'],
    ['payments', 'Stripe', 'Payments · API'],
    ['shipping', 'FedEx', 'Shipping · REST'],
    ['crm', 'Salesforce', 'Customer · CRM'],
  ],
  Manufacturing: [
    ['procurement', 'Procurement', 'Legacy API'],
    ['supplier', 'Suppliers', 'CSV'],
    ['inventory', 'Material inventory', 'ERP'],
    ['purchase', 'Purchase orders', 'SQL'],
    ['planning', 'Production plan', 'Excel'],
  ],
}

// Each rule describes necessary evidence and a specific, bounded change in one
// simulated system. Rule scores are completeness measures, not probabilities.
const eq = (key, value) => [[key], (data) => data[key] === value]
const compare = (a, b, op) => [[a, b], (data) => op(data[a], data[b])]
const mismatch = (a, b) => compare(a, b, (x, y) => x !== y)
const less = (a, b) => compare(a, b, (x, y) => x < y)
const enough = (a, b) => compare(a, b, (x, y) => x >= y)
const rule = (title, system, action, field, value, ...tests) => ({
  title,
  system,
  action,
  field,
  value,
  tests,
})

const mismatchRule = rule(
  'Inventory mismatch',
  'orders',
  'Reassign fulfilment to West warehouse',
  'warehouse',
  'West',
  eq('payment', 'Captured'),
  eq('warehouse', 'East'),
  eq('dispatch', 'Pending'),
  mismatch('listed', 'eastStock'),
  less('eastStock', 'quantity'),
  enough('westStock', 'quantity')
)
const paymentRule = rule(
  'Payment hold',
  'payments',
  'Flag payment for manual review',
  'review',
  'Requested',
  eq('payment', 'Held'),
  eq('dispatch', 'Pending'),
  enough('eastStock', 'quantity')
)
const shortageRule = rule(
  'Insufficient material stock',
  'inventory',
  'Create replenishment request',
  'replenishment',
  'Requested',
  less('available', 'required'),
  eq('supply', 'On time'),
  eq('reserved', 0)
)
const supplierRule = rule(
  'Late supplier dispatch',
  'procurement',
  'Request expedited delivery',
  'delivery',
  'Expedite requested',
  eq('supply', 'Delayed'),
  less('available', 'required'),
  eq('poStatus', 'Issued')
)

export const scenarios = {
  'Delayed shipment': {
    domain: 'Retail',
    title: 'Paid order has not shipped',
    description:
      'Payment cleared more than 24 hours ago. The customer has not received a dispatch confirmation.',
    rows: (n, alt) => [
      ['orders', 'Order', 'ORD-' + n, { warehouse: 'East', quantity: 3, customer: 'CUS-' + (n - 31) }],
      ['payments', 'Payment', 'PAY-' + n, { payment: alt ? 'Held' : 'Captured' }],
      ['inventory', 'Product', 'SKU-' + n, { listed: 12 }],
      ['warehouse', 'Warehouse', 'East / West', { eastStock: alt ? 12 : 0, westStock: 28 }],
      ['shipping', 'Shipment', 'SHP-' + n, { dispatch: 'Pending' }],
    ],
    rules: [mismatchRule, paymentRule],
  },
  'Inventory mismatch': {
    domain: 'Retail',
    title: 'Stock count differs across systems',
    description: 'Available quantity in the ordering system differs from the latest physical count.',
    rows: (n, alt) => [
      ['inventory', 'Product', 'SKU-' + n, { listed: 31 }],
      [
        'warehouse',
        'Warehouse',
        'East bay ' + n,
        { eastStock: alt ? 31 : 24, unmatchedReceipts: alt ? 0 : 7 },
      ],
      ['orders', 'Order', 'ORD-' + n, { reserved: alt ? 7 : 0, reservation: alt ? 'Expired' : 'Current' }],
    ],
    rules: [
      rule(
        'Unposted goods receipt',
        'inventory',
        'Request a stock recount',
        'recount',
        'Requested',
        mismatch('listed', 'eastStock'),
        eq('unmatchedReceipts', 7),
        eq('reserved', 0)
      ),
      rule(
        'Expired stock reservation',
        'orders',
        'Queue reservation reconciliation',
        'reconcile',
        'Queued',
        eq('reservation', 'Expired'),
        eq('reserved', 7),
        eq('unmatchedReceipts', 0)
      ),
    ],
  },
  'Duplicate payment': {
    domain: 'Retail',
    title: 'Duplicate payment record',
    description: 'Two entries reference a single payment attempt. Verify the ledger against the gateway.',
    rows: (n, alt) => [
      ['payments', 'Payment', 'PAY-' + n, { captures: alt ? 2 : 1, retries: 1 }],
      ['orders', 'Order', 'ORD-' + n, { ledgerEntries: 2, paymentAttempts: 1 }],
    ],
    rules: [
      rule(
        'Duplicate ledger entry',
        'orders',
        'Mark duplicate entry for reconciliation',
        'duplicate',
        'Flagged',
        eq('captures', 1),
        eq('ledgerEntries', 2),
        eq('retries', 1)
      ),
      rule(
        'Repeated payment capture',
        'payments',
        'Flag repeated capture for review',
        'review',
        'Requested',
        eq('captures', 2),
        eq('ledgerEntries', 2),
        eq('paymentAttempts', 1)
      ),
    ],
  },
  'Payment reconciliation': {
    domain: 'Retail',
    title: 'Settlement failed to reconcile',
    description: 'Payment confirmation and order balance do not agree.',
    rows: (n, alt) => [
      ['orders', 'Order', 'ORD-' + n, { ledger: 'Pending', invoice: 145 }],
      ['payments', 'Payment', 'PAY-' + n, { payment: 'Settled', amount: alt ? 140 : 145 }],
    ],
    rules: [
      rule(
        'Missing settlement update',
        'orders',
        'Replay settlement notification',
        'notification',
        'Replayed',
        eq('ledger', 'Pending'),
        eq('payment', 'Settled'),
        compare('amount', 'invoice', (a, b) => a === b)
      ),
      rule(
        'Partial settlement',
        'payments',
        'Request a balance review',
        'review',
        'Requested',
        eq('payment', 'Settled'),
        less('amount', 'invoice')
      ),
    ],
  },
  'Sync failure': {
    domain: 'Retail',
    title: 'Customer sync interrupted',
    description: 'A customer update has not reached order management.',
    rows: (n, alt) => [
      ['crm', 'Customer', 'CUS-' + n, { field: alt ? 'Mapped' : 'Unmapped', revision: 5 }],
      ['orders', 'Order', 'ORD-' + n, { appliedRevision: 4, lastRead: alt ? 'Timeout' : 'Complete' }],
    ],
    rules: [
      rule(
        'Unmapped CRM field',
        'crm',
        'Queue field mapping review',
        'review',
        'Requested',
        eq('field', 'Unmapped'),
        less('appliedRevision', 'revision')
      ),
      rule(
        'Import timeout',
        'orders',
        'Retry customer import',
        'import',
        'Queued',
        eq('lastRead', 'Timeout'),
        less('appliedRevision', 'revision')
      ),
    ],
  },
  'Supplier delay': {
    domain: 'Manufacturing',
    title: 'Inbound parts missed delivery',
    description: 'A supplier missed the scheduled dock window. The production line has limited stock.',
    rows: (n, alt) => materialRows(n, !alt),
    rules: [supplierRule, shortageRule],
  },
  'Purchase order mismatch': {
    domain: 'Manufacturing',
    title: 'Purchase order quantity mismatch',
    description: 'The supplier acknowledgement differs from the released purchase order.',
    rows: (n, alt) => [
      ['purchase', 'Order', 'PO-' + n, { units: 50, revision: 3 }],
      ['supplier', 'Supplier', 'SUP-' + n, { confirmed: 40, acceptedRevision: alt ? 3 : 2 }],
    ],
    rules: [
      rule(
        'Outdated purchase order',
        'purchase',
        'Resend the current purchase order',
        'reissue',
        'Requested',
        mismatch('units', 'confirmed'),
        less('acceptedRevision', 'revision')
      ),
      rule(
        'Partial supplier acknowledgement',
        'supplier',
        'Request quantity confirmation',
        'confirmation',
        'Requested',
        mismatch('units', 'confirmed'),
        compare('revision', 'acceptedRevision', (a, b) => a === b)
      ),
    ],
  },
  'Material shortage': {
    domain: 'Manufacturing',
    title: 'Insufficient material for production',
    description: 'The scheduled production run exceeds the reported available stock.',
    rows: materialRows,
    rules: [shortageRule, supplierRule],
  },
  'Missing purchase order': {
    domain: 'Manufacturing',
    title: 'Purchase order not found',
    description: 'An approved procurement request does not have a visible order.',
    rows: (n, alt) => [
      ['procurement', 'Request', 'REQ-' + n, { approved: true, exportStatus: alt ? 'Sent' : 'Failed' }],
      ['purchase', 'Order', 'PO-' + n, { poStatus: 'Missing', importStatus: alt ? 'Rejected' : 'Waiting' }],
    ],
    rules: [
      rule(
        'Failed procurement export',
        'procurement',
        'Retry approved export',
        'exportStatus',
        'Queued',
        eq('approved', true),
        eq('exportStatus', 'Failed'),
        eq('poStatus', 'Missing')
      ),
      rule(
        'Rejected order import',
        'purchase',
        'Queue purchase order review',
        'review',
        'Requested',
        eq('approved', true),
        eq('exportStatus', 'Sent'),
        eq('importStatus', 'Rejected')
      ),
    ],
  },
}

function materialRows(n, delayed) {
  return [
    ['procurement', 'Request', 'REQ-' + n, { delivery: 'Standard' }],
    ['supplier', 'Supplier', 'SUP-' + n, { supply: delayed ? 'Delayed' : 'On time' }],
    ['purchase', 'Order', 'PO-' + n, { poStatus: 'Issued' }],
    ['inventory', 'Product', 'MAT-' + n, { available: 15, reserved: 0 }],
    ['planning', 'Production', 'RUN-' + n, { required: 100 }],
  ]
}

export const categoriesFor = (domain) =>
  Object.keys(scenarios).filter((category) => scenarios[category].domain === domain)

// Legacy suppliers use UPPER_SNAKE_CASE headers. Spreadsheet numeric and
// boolean fields may be strings. Keep raw values in the source table.
export function encode(domain, fields) {
  if (domain === 'Retail') return fields
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k.replace(/[A-Z]/g, (m) => '_' + m).toUpperCase(), String(v)])
  )
}
export function normalize(fields) {
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [
      k.toUpperCase() === k ? k.toLowerCase().replace(/_(.)/g, (_, c) => c.toUpperCase()) : k,
      /^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v,
    ])
  )
}
export function fixtures(category, n, variant = 'standard') {
  const { domain, rows } = scenarios[category]
  const records = rows(n, variant === 'alternate').map(([connector, type, record, fields], i) => ({
    id: 'E-' + n + '-' + (i + 1),
    connector,
    type,
    record,
    fields: encode(domain, fields),
  }))
  if (variant === 'conflict') {
    const duplicate = records[1]
    const key = Object.keys(duplicate.fields)[0]
    records.push({ ...duplicate, id: 'E-' + n + '-X', fields: { ...duplicate.fields, [key]: 'Disputed' } })
  }
  if (variant === 'incomplete') records.splice(1, 1)
  return records
}

export function diagnose(category, records) {
  const values = {},
    refs = {},
    conflicts = new Set()
  for (const { id, fields } of records) {
    for (const [key, value] of Object.entries(normalize(fields))) {
      if (Object.hasOwn(values, key) && values[key] !== value) conflicts.add(key)
      values[key] = value
      refs[key] = id
    }
  }
  const ranked = scenarios[category].rules
    .map((rule) => {
      let count = 0
      const evidence = new Set(),
        missing = [],
        contrary = []
      for (const [keys, test] of rule.tests) {
        if (keys.some((k) => !Object.hasOwn(values, k)))
          missing.push(...keys.filter((k) => !Object.hasOwn(values, k)))
        else if (!keys.some((k) => conflicts.has(k)) && test(values)) {
          count++
          for (const key of keys) evidence.add(refs[key])
        } else contrary.push(...keys.map((k) => refs[k]))
      }
      return {
        rule,
        title: rule.title,
        score: Math.round((100 * count) / rule.tests.length),
        evidence: [...evidence],
        missing: [...new Set(missing)],
        contrary: [...new Set(contrary)],
      }
    })
    .sort((a, b) => b.score - a.score)
  const fullySupported = ranked.filter((h) => h.score === 100)
  const cause = !conflicts.size && fullySupported.length === 1 ? fullySupported[0].rule : null
  const limitation = conflicts.size
    ? 'Conflicting evidence for ' + [...conflicts].join(', ')
    : !cause
      ? 'Insufficient evidence for a single supported cause'
      : ''
  return { cause, limitation, hypotheses: ranked.map(({ rule, ...hypothesis }) => hypothesis) }
}
