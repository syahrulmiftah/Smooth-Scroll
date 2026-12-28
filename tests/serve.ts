import { createReadStream, existsSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'

/** Serves tests/pages, plus pictures and styles that arrive late. */
export async function servePages() {
  const dir = path.resolve('tests/pages')
  const server = http.createServer((req, res) => {
    const u = new URL(req.url!, 'http://x')
    if (u.pathname === '/slow.svg') {
      setTimeout(() => {
        res.setHeader('content-type', 'image/svg+xml')
        res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="${u.searchParams.get('h')}"><rect width="100%" height="100%" fill="#9bd"/></svg>`)
      }, +(u.searchParams.get('d') ?? 0))
      return
    }
    if (u.pathname === '/slow.css') {
      setTimeout(() => { res.setHeader('content-type', 'text/css'); res.end('body { background: #fff }') }, +(u.searchParams.get('d') ?? 0))
      return
    }
    const f = path.join(dir, path.basename(u.pathname))
    if (!existsSync(f) || u.pathname === '/') return void res.writeHead(404).end('no')
    res.setHeader('content-type', 'text/html')
    createReadStream(f).pipe(res)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() }
}
