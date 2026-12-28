import { randomUUID } from 'node:crypto'
import { Fault, check, database, snapshot, limit } from './db.mjs'
import { sign, current, sessionDigest, cookie } from './auth.mjs'
import { factorAction } from './mfa.mjs'
import { googleConfig, googleStart, googleFinish, identityCookie } from './google.mjs'
import { command, receive } from './operations.mjs'

async function read(req) {
  check(req.method === 'POST', 'Use POST.', 405)
  check(req.headers['content-type']?.split(';')[0].trim() === 'application/json', 'Use JSON.', 415)
  const max = 196608
  check(Number(req.headers['content-length'] || 0) <= max, 'Body too large.', 413)
  let value
  try {
    value = req.body
    if (value === undefined) {
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        check(size <= max, 'Body too large.', 413)
        chunks.push(chunk)
      }
      value = Buffer.concat(chunks)
    }
    if (Buffer.isBuffer(value) || typeof value === 'string') value = JSON.parse(value.toString())
    check(typeof value === 'object' && value && !Array.isArray(value), 'JSON object required.')
    check(Buffer.byteLength(JSON.stringify(value)) <= max, 'Body too large.', 413)
    return value
  } catch (e) {
    if (e instanceof Fault) throw e
    throw new Fault('Malformed JSON.')
  }
}

export function handler(hook = false, connect = database) {
  return async function request(req, res) {
    const requestId = randomUUID()
    res.setHeader('X-Request-ID', requestId)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    try {
      const origin =
        (process.env.VERCEL || process.env.AXIOM_HTTPS ? 'https' : 'http') + '://' + req.headers.host
      if (!hook)
        check(
          req.headers.origin === origin &&
            (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin'),
          'Use AxiomOps on the same origin.',
          403
        )
      const p = await read(req)
      const sql = connect()
      const ip = process.env.VERCEL
        ? String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || 'unknown').split(',')[0]
        : req.socket.remoteAddress
      const session = sessionDigest(req)
      let data
      if (hook) {
        await limit(sql, 'incoming:' + ip, 180, 60)
        data = await receive(sql, req.headers.authorization, p)
      } else if (p.action === 'googleConfig') {
        data = googleConfig()
      } else if (p.action === 'googleStart') {
        const start = await googleStart(sql, p, session, ip)
        res.setHeader('Set-Cookie', identityCookie(start.key))
        data = start.config
      } else if (p.action === 'googleFinish') {
        const next = await googleFinish(sql, p, session, ip, req.headers.cookie)
        res.setHeader('Set-Cookie', [cookie(next), identityCookie('')])
        data = { signedIn: true }
      } else if (p.action === 'logout') {
        await sql`delete from ops.sessions where digest=${session}`
        res.setHeader('Set-Cookie', [cookie(''), identityCookie('')])
        data = { signedOut: true }
      } else if (['register', 'login', 'recover', 'changePassword'].includes(p.action)) {
        const result = await sign(sql, p, ip, session)
        res.setHeader('Set-Cookie', cookie(result.session))
        data = { ...(await snapshot(sql, result.user, result.workspace)), recoveryCode: result.recoveryCode }
      } else {
        const user = await current(sql, session)
        data = ['mfaBegin', 'mfaConfirm', 'mfaRefresh', 'mfaDisable'].includes(p.action)
          ? await factorAction(sql, user, session, p)
          : await command(sql, user, session, p, origin)
      }
      res.end(JSON.stringify(data))
    } catch (error) {
      const known = error instanceof Fault
      if (!known) console.error('Request failed', requestId, error.name, error.code)
      res.statusCode = known ? error.status : 500
      res.end(
        JSON.stringify({
          error: known ? error.message : 'Unable to complete this request. Reference ' + requestId,
          requestId,
        })
      )
    }
  }
}
