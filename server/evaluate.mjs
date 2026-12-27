import { pathToFileURL } from 'node:url'
import { categoriesFor, fixtures, diagnose, scenarios, encode, normalize } from './scenarios.mjs'

// Independent expected labels and required evidence indices. These scenarios
// exercise the same fixture families as the demo, not a field benchmark.
const gold = {
  'Delayed shipment': [
    ['Inventory mismatch', '12345'],
    ['Payment hold', '1245'],
  ],
  'Inventory mismatch': [
    ['Unposted goods receipt', '123'],
    ['Expired stock reservation', '23'],
  ],
  'Duplicate payment': [
    ['Duplicate ledger entry', '12'],
    ['Repeated payment capture', '12'],
  ],
  'Payment reconciliation': [
    ['Missing settlement update', '12'],
    ['Partial settlement', '12'],
  ],
  'Sync failure': [
    ['Unmapped CRM field', '12'],
    ['Import timeout', '12'],
  ],
  'Supplier delay': [
    ['Late supplier dispatch', '2345'],
    ['Insufficient material stock', '245'],
  ],
  'Purchase order mismatch': [
    ['Outdated purchase order', '12'],
    ['Partial supplier acknowledgement', '12'],
  ],
  'Material shortage': [
    ['Insufficient material stock', '245'],
    ['Late supplier dispatch', '2345'],
  ],
  'Missing purchase order': [
    ['Failed procurement export', '12'],
    ['Rejected order import', '12'],
  ],
}
const abstain = 'Insufficient evidence'
const percent = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0)

export function dataset(domain) {
  const variants = ['standard', 'alternate', 'conflict', 'incomplete', 'shifted', 'standard']
  const categories = categoriesFor(domain)
  return Array.from({ length: 120 }, (_, i) => {
    const category = categories[i % categories.length]
    const variant = variants[Math.floor(i / categories.length) % variants.length]
    const records = fixtures(category, (domain === 'Retail' ? 30000 : 40000) + i, variant)
    // Vary magnitudes while preserving the intended relations across adapters.
    for (const row of records) {
      const fields = normalize(row.fields)
      for (const key of [
        'quantity',
        'listed',
        'eastStock',
        'westStock',
        'invoice',
        'amount',
        'appliedRevision',
        'revision',
        'acceptedRevision',
        'available',
        'required',
        'units',
        'confirmed',
      ]) {
        if (typeof fields[key] === 'number') fields[key] *= 1 + ((i * 7) % 11)
      }
      row.fields = encode(domain, fields)
    }
    const [cause, indices] = gold[category][Number(variant === 'alternate')]
    const ambiguous = ['incomplete', 'conflict'].includes(variant)
    const relevant = ambiguous ? [] : [...indices].map((index) => records[Number(index) - 1].id)
    if (variant === 'shifted') {
      // Known stress case. One adapter renamed a field without migrating its
      // mapping. The intended cause is unchanged. Missing evidence should stop execution.
      const record = records[Number(indices[0]) - 1]
      const firstKey = Object.keys(record.fields)[0]
      record.fields['legacy_' + firstKey] = record.fields[firstKey]
      delete record.fields[firstKey]
    }
    if (i % 2) records.reverse()
    return {
      id: domain[0] + '-' + (i + 1),
      scenario: category + ' / ' + variant,
      category,
      expected: ambiguous ? abstain : cause,
      relevant,
      records,
    }
  })
}

function predict({ category, records }, method) {
  if (method === 0) return { title: scenarios[category].rules[0].title, refs: [] }
  const used = method === 1 ? records.slice(0, 1) : records
  const { hypotheses, cause } = diagnose(category, used)
  if (method === 2 && !cause) return { title: abstain, refs: [] }
  const first = hypotheses[0]
  return { title: first.title, refs: first.evidence }
}

export function evaluate(domain) {
  const data = dataset(domain)
  const cases = []
  const results = ['Category baseline', 'Single record', 'Correlated rules'].map((name, method) => {
    let correct = 0,
      relevantRefs = 0,
      refs = 0,
      claims = 0,
      unsupported = 0,
      elapsedMs = 0
    for (const sample of data) {
      const { id, scenario, expected, relevant } = sample
      const start = performance.now()
      const prediction = predict(sample, method)
      elapsedMs += performance.now() - start
      if (prediction.title === expected) correct++
      if (prediction.title !== abstain) {
        claims++
        if (prediction.title !== expected || !relevant.every((ref) => prediction.refs.includes(ref)))
          unsupported++
      }
      refs += prediction.refs.length
      relevantRefs += prediction.refs.filter((ref) => relevant.includes(ref)).length
      if (method === 2) cases.push({ id, scenario, expected, predicted: prediction.title })
    }
    return {
      name,
      accuracy: percent(correct, data.length),
      precision: percent(relevantRefs, refs),
      unsupported: percent(unsupported, claims),
      latency: Number((elapsedMs / data.length).toFixed(5)),
      correct,
      relevantRefs,
      refs,
      claims,
      unsupportedClaims: unsupported,
    }
  })
  return { domain, samples: data.length, results, cases }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = process.argv.includes('--dataset') ? dataset : evaluate
  process.stdout.write(JSON.stringify(['Retail', 'Manufacturing'].map(output), null, 2) + '\n')
}
