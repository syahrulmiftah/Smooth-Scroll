import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { openQueue } from './queue-kit'
import { settingsFor, splitLinks } from '../shared/queue'
import { buildTimeline, DEFAULTS, shapeOf, shotsOf, type Section } from '../shared/timeline'

const { Queue } = await import('../server/queue')
const { keep, shotName, siteName, videoName } = await import('../server/save')
const { chooseFolder, isSaved, saveFolder } = await import('../server/folder')
const { site, folder, ask, links, start, until, finish, files, ffmpeg } = await openQueue('queue videos')
const quick = { ...DEFAULTS, fps: 30, speed: 2000, still: 0, maxClip: 5, format: 'custom', videoWidth: 400, videoHeight: 600 }

describe('names and shapes', () => {
  it('reads links however they are pasted', () => {
    expect(splitLinks(' a.com, b.com;\n"c.com"\r\n\n a.com https://d.com/x?a=1,2 ')).toEqual(['a.com', 'b.com', 'c.com', 'https://d.com/x?a=1,2'])
  })

  it('fits the video to each screen', () => {
    const size = (w: number) => { const { width, height } = shapeOf(settingsFor(DEFAULTS, w, true)); return [width, height] }
    expect([390, 820, 1440].map(size)).toEqual([[1080, 1920], [1080, 1440], [1920, 1080]])
    expect(settingsFor({ ...DEFAULTS, format: '1x1', pauseMode: 'own' }, 390, false)).toMatchObject({ format: '1x1', screen: 390, pauseMode: 'sections' })
  })

  it('gives every page and section a name of its own', () => {
    expect(videoName('https://www.a.com/', DEFAULTS)).toBe('a.com-scroll-1080p-60fps')
    expect(videoName('https://a.com/Blog/My%20post.html?x=1', DEFAULTS)).toBe('a.com-Blog-My-post-scroll-1080p-60fps')
    expect(videoName('https://a.com/..%2f..%5cx%zz', DEFAULTS)).not.toMatch(/[\\/%]/)
    expect(['https://alderco.framer.website/', 'https://www.example.co.id/Our%20work.html', 'https://blog.example.com', 'http://127.0.0.1:80/', 'https://nul.com'].map(siteName)).toEqual(['alderco', 'example-Our-work', 'blog.example', '127.0.0.1', 'nul_'])
    expect(shotName(2, 'What’s new? / Harga & Paket:')).toBe('03-what-s-new-harga-paket')
    expect(shotName(9, ' … ')).toBe('10')
  })

  it('cuts the video into one part for each place it rests', () => {
    const section = (top: number, label: string): Section => ({ top, height: 900, stop: top, label, path: '' })
    const all = [section(0, 'Hero'), section(1000, 'Work'), section(9000, 'Prices'), section(9800, 'Footer')]
    const s = { ...DEFAULTS, maxClip: Infinity, speed: 1000, still: 1, pauseLength: 0.5 }
    const shots = shotsOf(buildTimeline(s, 9600, [1000, 9000]), 30, all)
    expect(shots.map((x) => x.label)).toEqual(['Hero', 'Work', 'Prices', 'Footer'])
    // The long way to the prices is cut to its last three seconds.
    expect(shots.map((x) => (x.to - x.from) / 30)).toEqual([1, 1.5, 3.5, 1.6])
    // A page without pauses still has its top and its end, and one that doesn't scroll just the top.
    expect(shotsOf(buildTimeline(s, 9600, []), 30, all).map((x) => x.label)).toEqual(['Hero', 'Footer'])
    expect(shotsOf(buildTimeline(s, 0, []), 30, all.slice(0, 1))).toEqual([{ label: 'Hero', y: 0, from: 0, to: 30 }])
    // Without a still at the top there is a picture of it, but nothing to make a clip of.
    expect(shotsOf(buildTimeline({ ...s, still: 0 }, 9600, [1000]), 30, all)[0]).toEqual({ label: 'Hero', y: 0, from: 0, to: 1 })
  })
})

describe('saving', () => {
  const root = path.resolve('.work/keep')
  const inside = (d: string) => readdirSync(path.join(root, d)).sort()

  it('never mixes up sites, sizes or repeats', () => {
    rmSync(root, { recursive: true, force: true })
    const extras = path.join(root, 'extras')
    mkdirSync(path.join(extras, 'clips'), { recursive: true })
    writeFileSync(path.join(extras, 'clips/01.mp4'), 'clip')
    const video = path.join(root, 'video.mp4')
    writeFileSync(video, 'video')
    const batch = path.join(root, 'batch')
    const s = DEFAULTS
    expect(keep(video, extras, batch, 'https://example.com/', s)).toEqual({ name: 'example.com-scroll-1080p-60fps', file: path.join(batch, 'example/example.com-scroll-1080p-60fps.mp4') })
    keep(video, extras, batch, 'https://example.com/', s)
    keep(video, extras, batch, 'https://example.com/', { ...s, fps: 30 })
    keep(video, extras, batch, 'https://example.org/', s)
    keep(video, null, batch, 'https://example.com/', s)
    expect(inside('batch')).toEqual(['example', 'example.com-scroll-1080p-60fps.mp4', 'example.org'])
    expect(inside('batch/example')).toEqual([
      'clips', 'clips-1080p-30fps', 'clips-1080p-60fps (2)', 'example.com-scroll-1080p-30fps.mp4', 'example.com-scroll-1080p-60fps (2).mp4', 'example.com-scroll-1080p-60fps.mp4',
    ])
    expect(inside('batch/example.org')).toEqual(['clips', 'example.org-scroll-1080p-60fps.mp4'])
    // When something goes wrong nothing is left behind.
    expect(() => keep(path.join(root, 'none.mp4'), extras, batch, 'https://broken.com/', s)).toThrow('couldn’t be saved')
    expect(inside('batch')).not.toContain('broken')
  })

  it('goes to the chosen folder, and still opens what is in the one before', () => {
    const { SCROLL_SAVE, SCROLL_DATA } = process.env
    try {
      delete process.env.SCROLL_SAVE
      process.env.SCROLL_DATA = path.join(root, 'data')
      mkdirSync(process.env.SCROLL_DATA, { recursive: true })
      const usual = saveFolder()
      expect(path.basename(usual)).toBe('Website Scroll Videos')
      const [a, b] = ['a', 'b'].map((x) => path.join(root, x))
      chooseFolder(a)
      expect(saveFolder()).toBe(a)
      chooseFolder(b)
      chooseFolder(b)
      expect(saveFolder()).toBe(b)
      expect(readdirSync(b)).toEqual([])
      expect(JSON.parse(readFileSync(path.join(root, 'data/save-folder.json'), 'utf8')).earlier).toEqual([a, usual])
      expect([usual, path.join(a, 'x/y.mp4'), b, path.join(root, 'c'), root, 'C:/Windows'].map(isSaved)).toEqual([true, true, true, false, false, false])
      // A file is in the way, so there can't be a folder. The choice stays as it was.
      expect(() => chooseFolder(path.join(root, 'video.mp4/x'))).toThrow()
      expect(saveFolder()).toBe(b)
    } finally {
      for (const [k, v] of Object.entries({ SCROLL_SAVE, SCROLL_DATA })) if (v === undefined) delete process.env[k]; else process.env[k] = v
    }
  })
})

describe('the queue', () => {
  it('explains what is wrong with a list', async () => {
    expect((await links({ links: 'a.com nope', screens: [390] })).body.error).toContain('nope')
    expect((await links({ links: '', screens: [390] })).status).toBe(400)
    expect((await links({ links: 'a.com', screens: [] })).status).toBe(400)
    expect((await links({ links: Array.from({ length: 101 }, (_, i) => `a${i}.com`).join('\n'), screens: [390, 820] })).body.error).toContain('202')
    expect((await ask('/api/queue/page', 'POST', { pageId: 'x' })).status).toBe(404)
    expect((await ask('/api/queue')).body.items).toEqual([])
  })

  it('waits for the start, keeps the settings of each video, and carries on after a bad link', async () => {
    await links({ links: `${site.base}/phone.html\n${site.base}/missing.html`, screens: [390], settings: quick })
    await links({ links: `${site.base}/banners.html`, screens: [1000], settings: { ...quick, videoWidth: 300, videoHeight: 400 } })
    const { body } = await ask('/api/queue')
    expect(body.running).toBe(false)
    expect(body.items.map((i) => i.state.status)).toEqual(['waiting', 'waiting', 'waiting'])
    await start()
    // More can be added while videos are being made. They go into the same folder.
    await links({ links: `${site.base}/phone.html`, screens: [390], settings: quick })
    const end = await finish()
    expect(end.items.map((i) => i.state.status)).toEqual(['done', 'error', 'done', 'done'])
    expect(end.items[1].state.error).toMatch(/404|found|open/i)
    const batch = end.items[0].batch!
    expect(batch).toMatch(/^\d{4}-\d\d-\d\d \d\d\.\d\d/)
    expect(files(batch)).toEqual([0, 2, 3].map((i) => `${end.items[i].name}.mp4`).sort())
    expect(end.items[3].name).toBe(`${end.items[0].name} (2)`)
    expect(await ffmpeg(['-i', path.join(folder, batch, `${end.items[0].name}.mp4`), '-f', 'null', '-'])).toMatch(/400x600.*30 fps/)
    expect(await ffmpeg(['-i', path.join(folder, batch, `${end.items[2].name}.mp4`), '-f', 'null', '-'])).toMatch(/300x400.*30 fps/)
    // Trying again only touches what failed.
    await start(true)
    const later = await finish()
    expect(later.items.map((i) => i.state.status)).toEqual(['done', 'error', 'done', 'done'])
    expect(files(batch).length).toBe(3)
    expect((await ask('/api/queue?what=done', 'DELETE')).body.items.length).toBe(1)
    expect((await ask('/api/queue?what=all', 'DELETE')).body.items.length).toBe(0)
    expect(files(batch).length).toBe(3)
  }, 170000)

  it('stops at once, lets a video be taken out, and goes on later', async () => {
    await links({ links: `${site.base}/phone.html`, screens: [390, 500, 600], settings: quick })
    await start()
    await until((q) => q.items[0].state.status === 'done' && q.items[1].state.status === 'recording')
    // Taking out the one that is being made goes straight to the next.
    const { body } = await ask('/api/queue')
    await ask(`/api/queue/${body.items[1].id}`, 'DELETE')
    await until((q) => q.items[1].state.status === 'recording')
    await ask('/api/queue/stop', 'POST')
    const stopped = await finish()
    expect(stopped.items.map((i) => i.state.status)).toEqual(['done', 'waiting'])
    const { batch, name } = stopped.items[0]
    await start()
    const end = await finish()
    expect(end.items.map((i) => i.state.status)).toEqual(['done', 'done'])
    expect(end.items.map((i) => i.batch), 'still the same folder').toEqual([batch, batch])
    expect(end.items[0].name).toBe(name)
    expect(files(batch!).length).toBe(2)
  }, 120000)

  it('says so before recording if nothing can be saved', async () => {
    await ask('/api/queue?what=all', 'DELETE')
    writeFileSync(path.join(folder, 'in the way'), '')
    await links({ links: 'a.com', screens: [390] })
    process.env.SCROLL_SAVE = path.join(folder, 'in the way')
    try {
      const { status, body } = await start()
      expect([status, body.error]).toEqual([409, expect.stringContaining('Nothing can be saved in')])
      expect((await ask('/api/queue')).body).toMatchObject({ running: false, items: [{ state: { status: 'waiting' } }] })
    } finally {
      process.env.SCROLL_SAVE = folder
      await ask('/api/queue?what=all', 'DELETE')
    }
  })

  it('still finds videos that were made before the folder could be chosen', () => {
    const file = path.join(folder, 'old.json')
    writeFileSync(file, JSON.stringify([{ id: '1', url: 'https://a.com/', settings: DEFAULTS, own: [], state: { status: 'done', progress: 1 }, batch: 'then', name: 'a' }]))
    const q = new Queue()
    q.open(file)
    expect(q.items[0]).toMatchObject({ folder: path.join(folder, 'then'), file: path.join(folder, 'then', 'a.mp4') })
    expect(readFileSync(file, 'utf8')).toContain('a.mp4')
  })

  it('is still there after the app was closed', () => {
    const file = path.join(folder, 'queue.json')
    rmSync(file, { force: true })
    const a = new Queue()
    a.open(file)
    a.add([{ url: 'https://a.com/', settings: { ...DEFAULTS, speed: 900 }, own: [500] }, { url: 'https://b.com/', settings: DEFAULTS }])
    a.items[1].state = { status: 'recording', progress: 0.4 }
    a.remove(a.add([{ url: 'https://c.com/', settings: DEFAULTS }])[0].id)
    const b = new Queue()
    b.open(file)
    expect(b.items.map((i) => [i.url, i.state.status, i.settings.speed, i.own])).toEqual([['https://a.com/', 'waiting', 900, [500]], ['https://b.com/', 'waiting', DEFAULTS.speed, []]])
    expect(existsSync(`${file}.new`)).toBe(false)
  })
})
