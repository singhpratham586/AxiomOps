import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { handleApi } from './server/api.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
process.chdir(root)
const dist = path.join(root, 'dist')
const dev = process.argv.includes('--dev')
const open = process.argv.includes('--open')
const port = Number(process.env.PORT || 4173)
const host = open ? '127.0.0.1' : process.env.HOST || '127.0.0.1'
const types = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.html': 'text/html; charset=utf-8',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
}
const server = createServer()
const vite = dev
  ? await (
      await import('vite')
    ).createServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' })
  : null
if (!dev) await stat(path.join(dist, 'index.html'))

server.on('request', async (req, res) => {
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/demo' && process.env.AXIOM_HOSTED === '1') {
        const { default: demo } = await import('./api/demo.js')
        return await demo(req, res)
      }
      res.setHeader('Cache-Control', 'no-store')
      if (
        req.headers['sec-fetch-site'] === 'cross-site' ||
        (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
      ) {
        res.writeHead(403, { 'Content-Type': 'application/json' }).end('{"error":"Request origin mismatch"}')
        return
      }
      return await handleApi(req, res)
    }
    if (vite) return vite.middlewares(req, res)
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end()
    const name = decodeURIComponent(url.pathname)
    const file = path.resolve(dist, '.' + (path.extname(name) ? name : '/index.html'))
    const ext = path.extname(file)
    if (!file.startsWith(dist + path.sep) || !Object.hasOwn(types, ext)) return res.writeHead(404).end()
    const data = await readFile(file)
    res
      .writeHead(200, {
        'Content-Type': types[ext],
        'Cache-Control': name.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
      })
      .end(data)
  } catch (e) {
    if (!res.headersSent) res.writeHead(e.code === 'ENOENT' ? 404 : 500)
    res.end()
  }
})
server.once('error', (error) => {
  if (open && error.code === 'EADDRINUSE') server.listen(0, host)
  else throw error
})
server.once('listening', () => {
  const url = 'http://' + host + ':' + server.address().port
  console.log('AxiomOps listening at ' + url)
  if (open && process.platform === 'win32') {
    console.log('Keep this window open while you use the demo. Press Ctrl+C to stop.')
    execFile('explorer.exe', [url], { windowsHide: true }, () => {})
  }
})
server.listen(port, host)
