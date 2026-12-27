import { randomUUID } from 'node:crypto'
import { exchange } from '../server/checkpoint.mjs'
import { Problem, ensure } from '../server/engine.mjs'

export default async function demo(req, res) {
  const correlationId = randomUUID()
  res.setHeader('X-Request-ID', correlationId)
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  try {
    ensure(req.method === 'POST', 'POST required.', 405)
    ensure(req.headers['sec-fetch-site'] !== 'cross-site', 'Cross-origin calls are disabled.', 403)
    ensure(req.headers['content-type']?.split(';')[0].trim() === 'application/json', 'JSON required.', 415)
    ensure(Number(req.headers['content-length'] || 0) < 524288, 'Body too large.', 413)
    const secret = process.env.AXIOM_DEMO_KEY
    ensure(/^[0-9a-f]{64}$/i.test(secret || ''), 'The demo is not configured.', 503)
    let body
    try {
      body = req.body
      if (body === undefined) {
        const parts = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          ensure(size < 524288, 'Body too large.', 413)
          parts.push(chunk)
        }
        body = Buffer.concat(parts)
      }
      if (Buffer.isBuffer(body) || typeof body === 'string') body = JSON.parse(body.toString())
    } catch (err) {
      if (err instanceof Problem) throw err
      throw new Problem(400, 'Invalid JSON.')
    }
    const result = exchange(body, Buffer.from(secret, 'hex'))
    res.statusCode = result.status || 200
    res.end(JSON.stringify(result))
  } catch (err) {
    if (!(err instanceof Problem)) console.error({ correlationId, type: err.name, code: err.code })
    res.statusCode = err instanceof Problem ? err.status : 500
    res.end(
      JSON.stringify({
        data: {
          error: err instanceof Problem ? err.message : 'The demo could not process this request.',
          correlationId,
        },
      })
    )
  }
}
