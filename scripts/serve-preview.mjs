/**
 * Tiny static server for the standalone preview (no dependencies).
 *
 * Usage: node scripts/serve-preview.mjs [--port 4173] [--host 127.0.0.1]
 * Env: PORT, HOST
 * Serves preview/dist; / maps to index.html. Path traversal is rejected.
 */
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = resolve(root, 'preview/dist')

function argValue(name) {
  const index = process.argv.indexOf(name)
  return index !== -1 && process.argv[index + 1] !== undefined ? process.argv[index + 1] : undefined
}
const port = Number(argValue('--port') ?? process.env.PORT ?? 4173)
const host = argValue('--host') ?? process.env.HOST ?? '127.0.0.1'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers })
  res.end(body)
}

const server = createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' })
      return
    }
    const url = new URL(req.url ?? '/', 'http://' + (req.headers.host ?? host))
    let pathname
    try {
      pathname = decodeURIComponent(url.pathname)
    } catch {
      send(res, 400, 'Bad request', { 'Content-Type': 'text/plain; charset=utf-8' })
      return
    }
    if (pathname === '/' || pathname === '') pathname = '/index.html'
    const target = resolve(distDir, '.' + pathname)
    if (target !== distDir && !target.startsWith(distDir + sep)) {
      send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain; charset=utf-8' })
      return
    }
    let info
    try {
      info = await stat(target)
    } catch {
      send(res, 404, 'Not found: ' + pathname, { 'Content-Type': 'text/plain; charset=utf-8' })
      return
    }
    if (!info.isFile()) {
      send(res, 404, 'Not found: ' + pathname, { 'Content-Type': 'text/plain; charset=utf-8' })
      return
    }
    const type = MIME[extname(target).toLowerCase()] ?? 'application/octet-stream'
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': info.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    createReadStream(target).pipe(res)
  } catch (error) {
    send(res, 500, 'Internal error: ' + (error instanceof Error ? error.message : String(error)), { 'Content-Type': 'text/plain; charset=utf-8' })
  }
})

try {
  const probe = await stat(resolve(distDir, 'index.html'))
  if (!probe.isFile()) throw new Error('index.html is not a file')
} catch {
  console.error('preview/dist is missing. Run this first:')
  console.error('  node scripts/build-preview.mjs')
  process.exit(1)
}

server.on('error', error => {
  if (error && error.code === 'EADDRINUSE') {
    console.error('Port ' + port + ' is already in use. Try: node scripts/serve-preview.mjs --port 4174')
  } else {
    console.error(error)
  }
  process.exit(1)
})

server.listen(port, host, () => {
  console.log('DSH Orchestrator preview: http://' + host + ':' + port)
  console.log('  ?lang=ru | ?lang=en      language (default follows navigator)')
  console.log('  ?theme=dark | light      initial theme (toggle lives in the header)')
  console.log('  ?empty=1                 start with no runs to inspect the empty state')
  console.log('Serving ' + distDir + ' — Ctrl+C to stop.')
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 500).unref()
  })
}
