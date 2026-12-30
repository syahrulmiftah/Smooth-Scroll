import { existsSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BulkState } from '../shared/bulk'
import { bulkSettings, splitLinks } from '../shared/bulk'
import { DEFAULTS, shapeOf } from '../shared/timeline'

const folder = path.resolve('.work/bulk videos')
process.env.SCROLL_SAVE = folder
const { app } = await import('../server/app')
const { closeAll } = await import('../server/sessions')
const { ffmpeg } = await import('../server/encode')
const { videoName } = await import('../server/save')
const { servePages } = await import('./serve')

let site: Awaited<ReturnType<typeof servePages>>
beforeAll(async () => { rmSync(folder, { recursive: true, force: true }); site = await servePages() })
afterAll(() => { closeAll(); site.close() })

const ask = async (url: string, init: RequestInit = {}) => {
  const r = await app.request(`http://127.0.0.1:4317${url}`, { ...init, headers: { host: '127.0.0.1:4317' } })
  return { status: r.status, body: await r.json() as BulkState & { error?: string } }
}
const start = (body: object) => ask('/api/bulk', { method: 'POST', body: JSON.stringify(body) })
const finish = async (id: string) => {
  for (;;) {
    const { body } = await ask(`/api/bulk/${id}`)
    if (!body.running) return body
    await new Promise((r) => setTimeout(r, 200))
  }
}
const quick = { ...DEFAULTS, fps: 30, speed: 2000, still: 0, maxClip: 5 }

describe('many videos at once', () => {
  it('reads links however they are pasted', () => {
    expect(splitLinks(' a.com, b.com;\n"c.com"\r\n\n a.com https://d.com/x?a=1,2 ')).toEqual(['a.com', 'b.com', 'c.com', 'https://d.com/x?a=1,2'])
  })

  it('fits the video to each screen', () => {
    const size = (w: number) => { const { width, height } = shapeOf(bulkSettings(DEFAULTS, w, true)); return [width, height] }
    expect([390, 820, 1440].map(size)).toEqual([[1080, 1920], [1080, 1440], [1920, 1080]])
    expect(bulkSettings({ ...DEFAULTS, format: '1x1', pauseMode: 'own' }, 390, false)).toMatchObject({ format: '1x1', screen: 390, pauseMode: 'sections' })
  })

  it('gives every page of a site its own name', () => {
    expect(videoName('https://www.a.com/', DEFAULTS, true)).toBe('a.com-scroll-1080p-60fps.mp4')
    expect(videoName('https://a.com/Blog/My%20post.html?x=1', DEFAULTS, true)).toBe('a.com-Blog-My-post-scroll-1080p-60fps.mp4')
    expect(videoName('https://a.com/..%2f..%5cx%zz', DEFAULTS, true)).not.toMatch(/[\\/%]/)
  })

  it('explains what is wrong with a list', async () => {
    expect((await start({ links: 'a.com nope', screens: [390] })).body.error).toContain('nope')
    expect((await start({ links: '', screens: [390] })).status).toBe(400)
    expect((await start({ links: 'a.com', screens: [] })).status).toBe(400)
    expect((await start({ links: Array.from({ length: 101 }, (_, i) => `a${i}.com`).join('\n'), screens: [390, 820] })).body.error).toContain('202')
  })

  it('records every link at every width, and carries on after a bad one', async () => {
    const links = `${site.base}/phone.html\n${site.base}/missing.html\n${site.base}/banners.html`
    const { body } = await start({ links, screens: [390, 1000], fit: false, settings: { ...quick, format: 'custom', videoWidth: 400, videoHeight: 600 } })
    expect(body.items.length).toBe(6)
    expect((await start({ links, screens: [390] })).status, 'one list at a time').toBe(409)
    const end = await finish(body.id)
    expect(end.items.map((i) => i.state.status)).toEqual(['done', 'done', 'error', 'error', 'done', 'done'])
    expect(end.items[2].state.error).toMatch(/404|found|open/i)
    expect(new Set(end.items.map((i) => i.name)).size).toBe(5)
    for (const i of end.items) if (i.name) expect(await ffmpeg(['-i', path.join(folder, i.name), '-f', 'null', '-'])).toMatch(/400x600.*30 fps/)
    expect(readdirSync(folder).length).toBe(4)
  }, 170000)

  it('stops at once, keeps what is done, and can go on later', async () => {
    const { body } = await start({ links: `${site.base}/phone.html`, screens: [390, 500], fit: false, settings: { ...quick, format: 'custom', videoWidth: 300, videoHeight: 400 } })
    for (;;) {
      const { body: b } = await ask(`/api/bulk/${body.id}`)
      if (b.items[0].state.status === 'done' && b.items[1].state.status !== 'waiting') break
      await new Promise((r) => setTimeout(r, 100))
    }
    await ask(`/api/bulk/${body.id}`, { method: 'DELETE' })
    const stopped = await finish(body.id)
    expect(stopped.items.map((i) => i.state.status)).toEqual(['done', 'cancelled'])
    const first = stopped.items[0].name!
    await ask(`/api/bulk/${body.id}/retry`, { method: 'POST' })
    const end = await finish(body.id)
    expect(end.items.map((i) => i.state.status)).toEqual(['done', 'done'])
    expect(end.items[0].name).toBe(first)
    expect(existsSync(path.join(folder, end.items[1].name!))).toBe(true)
  }, 120000)
})
