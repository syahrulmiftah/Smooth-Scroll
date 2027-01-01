import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FFMPEG } from '../server/encode'
import { Queue } from '../server/queue'
import { DEFAULTS, type Settings } from '../shared/timeline'
import { servePages } from './serve'

let site: Awaited<ReturnType<typeof servePages>>
let root = ''
beforeAll(async () => { site = await servePages(); root = mkdtempSync(path.join(os.tmpdir(), 'shots-')); process.env.SCROLL_SAVE = root })
afterAll(() => { site.close(); rmSync(root, { recursive: true, force: true }); delete process.env.SCROLL_SAVE })

/** Width, height and the colours (RGB) at some places, given as shares of the picture. */
export function look(file: string, at: [number, number][] = []) {
  const raw = execFileSync(FFMPEG, ['-loglevel', 'error', '-i', file, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'ppm', '-'], { maxBuffer: 2e8 })
  const head = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(raw.subarray(0, 40).toString('latin1'))!
  const [w, h] = [+head[1], +head[2]]
  const data = raw.subarray(head[0].length)
  return { width: w, height: h, colours: at.map(([x, y]) => { const i = (Math.floor(y * (h - 1)) * w + Math.floor(x * (w - 1))) * 3; return [...data.subarray(i, i + 3)] }) }
}
const all = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(path.join(dir, e.name)).map((f) => `${e.name}/${f}`) : [e.name])).sort()

async function run(orders: { page: string; over: Partial<Settings> }[]) {
  const q = new Queue()
  q.add(orders.map((o) => ({ url: `${site.base}/${o.page}.html`, settings: { ...DEFAULTS, ...o.over } })))
  q.start()
  await q.wait(150_000)
  for (const i of q.items) expect(i.state.error).toBeUndefined()
  return { items: q.items, dir: q.items[0].folder! }
}

describe('pictures without a video', () => {
  it('takes the top of each page in every size, all in one folder', async () => {
    const sizes = [{ width: 1920, height: 1080 }, { width: 1080, height: 1350 }, { width: 1200, height: 630 }, { width: 1501, height: 499, name: 'My Banner!' }]
    const { items, dir } = await run([{ page: 'semantic', over: { output: 'hero', shotSizes: sizes } }, { page: 'preloader', over: { output: 'hero', shotSizes: sizes.slice(0, 1), shotFormat: 'jpg', shotSharp: true, screen: 390 } }])
    const names = all(dir)
    expect(names).toHaveLength(5)
    for (const end of ['16x9-1920x1080.png', '4x5-1080x1350.png', '1200x630.png', 'my-banner-1501x499.png', '16x9-1920x1080-screen390@2x.jpg']) expect(names.some((n) => n.endsWith(`-${end}`)), end).toBe(true)
    for (const n of names) {
      const [, w, h] = /(\d+)x(\d+)(?:-screen390@2x)?\.\w+$/.exec(n)!
      const k = n.includes('@2x') ? 2 : 1
      const { width, height } = look(path.join(dir, n))
      expect([width, height], n).toEqual([+w * k, +h * k])
    }
    expect(items[0].shots).toBe(4)
    expect(items[0].state.bytes).toBeGreaterThan(10_000)
    expect(items[0].duration).toBeUndefined()
    // The loading screen is over by the time the picture is taken.
    const [over] = look(path.join(dir, names.find((n) => n.endsWith('.jpg'))!), [[0.5, 0.98]]).colours
    expect(over[1]).toBeGreaterThan(140)
    expect(over[0]).toBeLessThan(30)
  }, 160_000)

  it('takes every section, in a folder for each page and size', async () => {
    const { items, dir } = await run([
      { page: 'semantic', over: { output: 'sections', shotSizes: [{ width: 1280, height: 720 }, { width: 800, height: 800 }] } },
      { page: 'framer', over: { output: 'sections', shotSizes: [{ width: 1280, height: 720 }] } },
    ])
    const names = all(dir)
    const folders = [...new Set(names.map((n) => path.posix.dirname(n)))]
    expect(folders).toHaveLength(3)
    expect(folders.filter((f) => f.endsWith('/1280x720')).length + folders.filter((f) => f.endsWith('/800x800')).length).toBe(2)
    expect(folders.filter((f) => !f.includes('/'))).toHaveLength(1)
    const mine = names.filter((n) => n.includes('/1280x720/')).map((n) => path.posix.basename(n))
    expect(mine[0]).toMatch(/^01-/)
    expect(mine.length).toBeGreaterThan(4)
    expect(mine.join()).toContain('pricing')
    expect(items[0].shots).toBe(names.filter((n) => n.includes('/1280x720/') || n.includes('/800x800/')).length)
    for (const n of names) expect(statSync(path.join(dir, n)).size).toBeGreaterThan(1000)
  }, 160_000)
})
