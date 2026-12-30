import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { createReadStream, statSync } from 'node:fs'
import { Hono, type Context } from 'hono'
import { DEFAULTS, FORMATS, LIMITS, viewOf, type Settings, type ViewKey } from '../shared/timeline'
import { bulkSettings, MAX_BULK, splitLinks } from '../shared/bulk'
import { bulks, startBulk } from './bulk'
import { ROOT } from './chrome'
import { Job, jobs, openPage, pages } from './sessions'
import { getTools, setup } from './tools'

const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/

/** Only settings the sliders can produce get through. */
export function cleanSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const pick = <T>(v: unknown, all: readonly T[], d: T) => (all.includes(v as T) ? (v as T) : d)
  const num = (k: keyof typeof LIMITS) => {
    const v = Number(r[k])
    return Number.isFinite(v) ? Math.min(LIMITS[k].max, Math.max(LIMITS[k].min, v)) : DEFAULTS[k]
  }
  return {
    motion: pick(r.motion, ['smooth', 'gentle', 'glide', 'steady'] as const, DEFAULTS.motion),
    pauseMode: pick(r.pauseMode, ['none', 'sections', 'even', 'own'] as const, DEFAULTS.pauseMode),
    format: pick(r.format, [...Object.keys(FORMATS), 'custom'] as Settings['format'][], DEFAULTS.format),
    fps: pick(r.fps, [60, 30] as const, DEFAULTS.fps),
    strength: num('strength'), speed: num('speed'), still: num('still'), maxClip: num('maxClip'),
    evenCount: Math.round(num('evenCount')), pauseLength: num('pauseLength'),
    screen: Math.round(num('screen')), videoWidth: Math.round(num('videoWidth')), videoHeight: Math.round(num('videoHeight')),
    clean: typeof r.clean === 'boolean' ? r.clean : DEFAULTS.clean,
  }
}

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
  const busy = new Set([...jobs.values()].filter((j) => !j.finished).map((j) => j.pageId))
  for (const [id, p] of pages) if (!busy.has(id)) { p.close(); pages.delete(id) }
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

app.post('/api/renders', async (c) => {
  const body = await readJson(c)
  const p = pages.get(String(body.pageId))
  if (!p) return c.json({ error: 'This page isn’t loaded any more. Press Load again.' }, 404)
  const own = Array.isArray(body.own) ? body.own.map(Number).filter(Number.isFinite) : []
  const job = new Job(p, cleanSettings(body.settings), own)
  jobs.set(job.id, job)
  return c.json({ id: job.id, ...job.state })
})

app.get('/api/renders/:id', (c) => {
  const j = jobs.get(c.req.param('id'))
  return j ? c.json({ id: j.id, ...j.state }) : c.json({ error: 'That video was deleted. Make it again.' }, 404)
})

app.get('/api/renders/:id/live.jpg', (c) => picture(c, jobs.get(c.req.param('id'))?.live))

app.delete('/api/renders/:id', (c) => {
  jobs.get(c.req.param('id'))?.stop.abort()
  return c.json({ ok: true })
})

app.get('/api/renders/:id/file', (c) => {
  const j = jobs.get(c.req.param('id'))
  if (j?.state.status !== 'done') return c.json({ error: 'That video was deleted. Make it again.' }, 404)
  return send(c, j.file, 'video/mp4', j.name)
})

/** How an AI app starts server/mcp.ts. The installed app runs it with its own program file. */
app.get('/api/ai', (c) => {
  const bundled = path.join(ROOT, 'server/mcp.mjs')
  return c.json(existsSync(bundled)
    ? { command: process.env.SCROLL_EXE ?? process.execPath, args: [bundled], env: { ELECTRON_RUN_AS_NODE: '1' } }
    : { command: process.execPath, args: [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'server/mcp.ts')], env: {} })
})

/* Many videos at once */
app.post('/api/bulk', async (c) => {
  const body = await readJson(c)
  const links = splitLinks(String(body.links ?? ''))
  const urls = [...new Set(links.map(cleanUrl))]
  const bad = links.filter((l) => !cleanUrl(l))
  if (bad.length) return c.json({ error: `${bad.length === 1 ? 'This doesn’t' : 'These don’t'} look like a web address: ${bad.slice(0, 5).join(', ')}` }, 400)
  const widths = (Array.isArray(body.screens) ? body.screens : []).map((w) => cleanSettings({ screen: w }).screen)
  const screens = [...new Set(widths)]
  if (!urls.length) return c.json({ error: 'Paste at least one link.' }, 400)
  if (!screens.length) return c.json({ error: 'Choose at least one screen.' }, 400)
  if (urls.length * screens.length > MAX_BULK) return c.json({ error: `That’s ${urls.length * screens.length} videos. ${MAX_BULK} at a time is the most.` }, 400)
  if ([...bulks.values()].some((b) => !b.finished)) return c.json({ error: 'Other videos are still being made.' }, 409)
  const s = cleanSettings(body.settings)
  return c.json(startBulk(urls.flatMap((url) => screens.map((w) => ({ url: url!, settings: bulkSettings(s, w, body.fit === true) })))).state())
})
app.get('/api/bulk/latest', (c) => c.json([...bulks.values()].at(-1)?.state() ?? null))
app.get('/api/bulk/:id', (c) => {
  const b = bulks.get(c.req.param('id'))
  return b ? c.json(b.state()) : c.json({ error: 'That list is gone. The finished videos are still in their folder.' }, 404)
})
app.get('/api/bulk/:id/live.jpg', (c) => picture(c, bulks.get(c.req.param('id'))?.live))
app.get('/api/bulk/:id/:n/file', (c) => {
  const b = bulks.get(c.req.param('id'))
  const name = b?.items[Number(c.req.param('n'))]?.name
  return b && name ? send(c, path.join(b.folder, name), 'video/mp4') : c.json({ error: 'Not found' }, 404)
})
app.post('/api/bulk/:id/retry', (c) => {
  const b = bulks.get(c.req.param('id'))
  b?.retry()
  return b ? c.json(b.state()) : c.json({ error: 'That list is gone.' }, 404)
})
app.delete('/api/bulk/:id', (c) => {
  bulks.get(c.req.param('id'))?.cancel()
  return c.json({ ok: true })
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
