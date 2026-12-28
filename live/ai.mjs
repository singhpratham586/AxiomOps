import { Fault } from './db.mjs'
import { guides } from './guides.mjs'
import { vectors } from './vectors.mjs'

const model = 'GTE-small'
const unpack = (s) => new Float32Array(Uint8Array.from(Buffer.from(s, 'base64')).buffer)
const prototypes = vectors.map(unpack)
const similarity = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0)
const unavailable = 'The AI encoder is unavailable. Try again or submit a manual proposal.'

// The encoder never receives credentials, membership lists or other incidents.
// Only the server performs the workspace-specific nearest-neighbor search.
export async function encode(text) {
  try {
    const { AXIOM_MODEL_URL: url, AXIOM_MODEL_TOKEN: token } = process.env
    if (!url || !token || !/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/incident-embedding$/.test(url))
      throw new Error('Missing model configuration')
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(18000),
      redirect: 'error',
    })
    if (!response.ok) throw new Error('Encoder failure')
    const result = await response.json()
    const v = result.vector
    if (
      result.model !== 'gte-small' ||
      !Array.isArray(v) ||
      v.length !== 384 ||
      !v.every(Number.isFinite) ||
      Math.abs(similarity(v, v) - 1) > 0.01
    )
      throw new Error('Invalid model output')
    return new Float32Array(v)
  } catch {
    throw new Fault(unavailable, 503)
  }
}

export function rank(vector, history = []) {
  const ranked = prototypes
    .map((v, index) => ({ guide: guides[index], score: similarity(v, vector) }))
    .sort((a, b) => b.score - a.score)
  const first = ranked[0]
  const related = history
    .map((row) => ({ id: row.id, score: similarity(unpack(row.embedding), vector) }))
    .filter((row) => row.score >= 0.91)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
  // Conservative retrieval heuristics, not probabilities or diagnosis thresholds.
  const matched = first.score >= 0.84 && first.score - ranked[1].score >= 0.012
  return { first, related, matched }
}
export async function investigate({ title, description, severity }, history) {
  const input = [title, description, 'Severity: ' + severity].filter(Boolean).join('\n')
  // Preserve the heading and final observations on long reports.
  const content = input.length > 1400 ? input.slice(0, 940) + '\n…\n' + input.slice(-450) : input
  const vector = await encode(content)
  const { first, related, matched } = rank(vector, history)
  const [guide, , cause, plan] = first.guide
  const observations = description
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const evidence = [
    title,
    ...new Set([...observations.slice(0, 3), observations.at(-1)].filter(Boolean).map((s) => s.slice(0, 280))),
  ]
  return {
    embedding: Buffer.from(vector.buffer).toString('base64'),
    findings: {
      model,
      guide: matched ? guide : null,
      similarity: Number(first.score.toFixed(3)),
      related: related.map((i) => i.id),
      evidence,
      cause: matched ? cause : 'No clear guide match. The cause is undetermined.',
      plan: matched
        ? plan
        : 'Collect a timestamped example, identify the affected system and compare with the last successful run. Confirm impact with the service owner. Review the evidence before proposing a change. Do not modify the system on the basis of this match.',
    },
  }
}
