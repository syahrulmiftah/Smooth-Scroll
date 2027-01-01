import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { createReadStream, statSync } from 'node:fs'
import { Hono, type Context } from 'hono'
import { cleanSettings } from '../shared/settings'
import { isPictureName } from '../shared/frame'
import { shapeOf, viewOf, type ViewKey } from '../shared/timeline'
import { MAX_QUEUE, settingsFor, splitLinks } from '../shared/queue'
import { backgroundFile, keepBackground } from './cover'
import { findPages } from './find'
import { queue, type Order } from './queue'
import { ROOT } from './chrome'
import { browsing, explain, openPage, pages } from './sessions'
import { getTools, setup } from './tools'

const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/

export function cleanUrl(raw: unknown): string | null {
  const text = String(raw ?? '').trim()
  if (!text || /\s/.test(text)) return null
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`)
    if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password) return null
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null
    return u.href
  } catch {
    return null
  }
}

const send = (c: Context, file: string, type: string, download?: string) => {
  if (!existsSync(file)) return c.json({ error: 'That file is gone. Load the page again.' }, 404)
  c.header('content-type', type)
  c.header('content-length', String(statSync(file).size))
  c.header('cache-control', 'no-store')
  if (download) c.header('content-disposition', `attachment; filename="${download.replace(/[^\w.-]/g, '_')}"`)
  return c.body(Readable.toWeb(createReadStream(file)) as ReadableStream)
}

const picture = (c: Context, jpeg?: Buffer) =>
  jpeg ? c.body(new Uint8Array(jpeg), 200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }) : c.json({ error: 'Not found' }, 404)

export const app = new Hono()

// Other websites open in your browser must not be able to talk to this server.
app.use('*', async (c, next) => {
  if (!LOCAL.test(c.req.header('host') ?? '')) return c.text('Not allowed', 403)
  const origin = c.req.header('origin')
  if (origin && !LOCAL.test(origin.replace(/^https?:\/\//, ''))) return c.text('Not allowed', 403)
  const site = c.req.header('sec-fetch-site')
  if (c.req.path.startsWith('/api/') && site === 'cross-site') return c.text('Not allowed', 403)
  await next()
})

const readJson = async (c: Context): Promise<Record<string, unknown>> => {
  const j: unknown = await c.req.json().catch(() => null)
  return j && typeof j === 'object' ? (j as Record<string, unknown>) : {}
}
const isView = (a: unknown): a is ViewKey => typeof a === 'string' && !!viewOf(a)

app.get('/api/setup', (c) => c.json(setup))
app.post('/api/setup', (c) => {
  void getTools()
  return c.json(setup)
})

app.post('/api/pages', async (c) => {
  const body = await readJson(c)
  const url = cleanUrl(body.url)
  if (!url) return c.json({ error: 'That doesn’t look like a web address. Try something like example.com.' }, 400)
  if (!isView(body.view)) return c.json({ error: 'Unknown format.' }, 400)
  // One page at a time: the previous one makes room.
  for (const [id, p] of pages) { p.close(); pages.delete(id) }
  return c.json(openPage(url, body.view).state())
})

app.get('/api/pages/:id', (c) => {
  const p = pages.get(c.req.param('id'))
  if (!p) return c.json({ error: 'This page isn’t loaded any more. Press Load again.' }, 404)
  p.used = Date.now()
  const a = c.req.query('view')
  if (isView(a) && !p.views.has(a)) p.focus(a)
  return c.json(p.state())
})

app.get('/api/pages/:id/:view/:file', async (c) => {
  const p = pages.get(c.req.param('id'))
  const a = c.req.param('view')
  if (!p || !isView(a)) return c.json({ error: 'Not found' }, 404)
  p.used = Date.now()
  if (c.req.param('file') === 'live.jpg') return picture(c, p.views.get(a)?.live)
  const wanted = c.req.param('file') === 'page.png' ? p.view(a) : p.views.get(a)
  if (!wanted) return c.json({ error: 'Not found' }, 404)
  const { dir } = wanted
  const host = new URL(p.url).hostname.replace(/^www\./, '')
  if (c.req.param('file') === 'map.jpg') return send(c, path.join(dir, 'map.jpg'), 'image/jpeg')
  if (c.req.param('file') === 'preview.mp4') return send(c, path.join(dir, 'preview.mp4'), 'video/mp4')
  if (c.req.param('file') === 'page.png') {
    await wanted.photo
    return send(c, path.join(dir, 'page.png'), 'image/png', `${host}-full-page.png`)
  }
  return c.json({ error: 'Not found' }, 404)
})

/** All pages of a website, to choose from. */
app.post('/api/site-pages', async (c) => {
  const url = cleanUrl((await readJson(c)).url)
  if (!url) return c.json({ error: 'That doesn’t look like a web address. Try something like example.com.' }, 400)
  const { signal } = c.req.raw
  try {
    return c.json(await browsing.run(() => findPages(url, signal), signal))
  } catch (e) {
    return c.json({ error: signal.aborted ? '' : explain(e) }, 400)
  }
})

/* Own pictures for the background of a frame */
app.post('/api/backgrounds', async (c) => {
  const bytes = Buffer.from(await c.req.arrayBuffer())
  if (!bytes.length || bytes.length > 60e6) return c.json({ error: 'That picture is too big. 60 MB is the most.' }, 400)
  try {
    return c.json({ name: await keepBackground(bytes) })
  } catch (e) {
    return c.json({ error: explain(e) }, 400)
  }
})
app.get('/api/backgrounds/:name', (c) => {
  const name = c.req.param('name')
  return name && isPictureName(name) ? send(c, backgroundFile(name), 'image/jpeg') : c.json({ error: 'Not found' }, 404)
})

/** How an AI app starts server/mcp.ts. The installed app runs it with its own program file. */
app.get('/api/ai', (c) => {
  const bundled = path.join(ROOT, 'server/mcp.mjs')
  return c.json(existsSync(bundled)
    ? { command: process.env.SCROLL_EXE ?? process.execPath, args: [bundled], env: { ELECTRON_RUN_AS_NODE: '1' } }
    : { command: process.execPath, args: [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'server/mcp.ts')], env: {} })
})

/* The queue */
const add = (c: Context, orders: Order[], instead?: string) => {
  const total = queue.items.length + orders.length
  if (total > MAX_QUEUE) return c.json({ error: `That would be ${total} videos in the queue. ${MAX_QUEUE} is the most.` }, 400)
  if (orders.some((o) => o.settings.output !== 'video' && !o.settings.shotSizes.length)) return c.json({ error: 'Choose at least one size for the pictures.' }, 400)
  queue.add(orders, instead)
  return c.json(queue.state())
}
/** The page that is open in the editor, exactly as it looks there. */
app.post('/api/queue/page', async (c) => {
  const body = await readJson(c)
  const p = pages.get(String(body.pageId))
  if (!p) return c.json({ error: 'This page isn’t loaded any more. Press Load again.' }, 404)
  const settings = cleanSettings(body.settings)
  const own = Array.isArray(body.own) ? body.own.map(Number).filter(Number.isFinite) : []
  return add(c, [{ url: p.url, settings, own, page: p.measured(shapeOf(settings).view) }], String(body.instead ?? ''))
})
/** Many links at once, each at every screen. */
app.post('/api/queue/links', async (c) => {
  const body = await readJson(c)
  const links = splitLinks(String(body.links ?? ''))
  const urls = [...new Set(links.map(cleanUrl))]
  const bad = links.filter((l) => !cleanUrl(l)).slice(0, 5).join(', ')
  if (bad) return c.json({ error: `This doesn’t look like a web address: ${bad}` }, 400)
  const widths = (Array.isArray(body.screens) ? body.screens : []).map((w) => cleanSettings({ screen: w }).screen)
  const screens = [...new Set(widths)]
  if (!urls.length) return c.json({ error: 'Paste at least one link.' }, 400)
  if (!screens.length) return c.json({ error: 'Choose at least one screen.' }, 400)
  const s = cleanSettings(body.settings)
  return add(c, urls.flatMap((url) => screens.map((w) => ({ url: url!, settings: settingsFor(s, w, body.fit === true) }))))
})
app.get('/api/queue', (c) => c.json(queue.state()))
app.get('/api/queue/live.jpg', (c) => picture(c, queue.live))
app.post('/api/queue/start', async (c) => {
  const { again } = await readJson(c)
  try {
    queue.start(again === true)
  } catch (e) {
    return c.json({ error: explain(e) }, 409)
  }
  return c.json(queue.state())
})
app.post('/api/queue/stop', (c) => {
  queue.stop()
  return c.json(queue.state())
})
app.delete('/api/queue', (c) => {
  queue.clear(c.req.query('what') === 'all' ? 'all' : 'done')
  return c.json(queue.state())
})
app.delete('/api/queue/:id', (c) => {
  queue.remove(c.req.param('id'))
  return c.json(queue.state())
})
app.get('/api/queue/:id/file', (c) => {
  const i = queue.items.find((x) => x.id === c.req.param('id'))
  return i?.file ? send(c, i.file, { '.png': 'image/png', '.jpg': 'image/jpeg' }[path.extname(i.file)] ?? 'video/mp4') : c.json({ error: 'Not found' }, 404)
})

/* The built interface */
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
app.get('*', async (c) => {
  if (c.req.path.startsWith('/api/')) return c.json({ error: 'Not found' }, 404)
  const dist = path.join(ROOT, 'dist')
  const want = path.join(dist, path.normalize(decodeURIComponent(c.req.path)))
  const file = want.startsWith(dist + path.sep) && path.extname(want) && existsSync(want) ? want : path.join(dist, 'index.html')
  if (!existsSync(file)) return c.text('Run "npm start" to build the interface first.', 503)
  c.header('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream')
  return c.body(await readFile(file))
})
