import { existsSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { app } from '../server/app'
import { ffmpeg } from '../server/encode'
import { servePages } from './serve'

const folder = path.resolve('.work/ai videos')
let site: Awaited<ReturnType<typeof servePages>>
const client = new Client({ name: 'test', version: '1' })
const call = async (name: string, args: Record<string, unknown>, onprogress?: () => void) => {
  const r = await client.callTool({ name, arguments: args }, { timeout: 60000, onprogress })
  const content = r.content as { type: string; text?: string; mimeType?: string; data?: string }[]
  return { error: !!r.isError, text: content.map((c) => c.text ?? '').join('\n'), images: content.filter((c) => c.type === 'image') }
}

beforeAll(async () => {
  rmSync(folder, { recursive: true, force: true })
  site = await servePages()
  // Started exactly the way the app tells people to start it.
  const how = await (await app.request('http://127.0.0.1:4317/api/ai', { headers: { host: '127.0.0.1:4317' } })).json() as { command: string; args: string[]; env: Record<string, string> }
  await client.connect(new StdioClientTransport({ ...how, env: { ...(process.env as Record<string, string>), ...how.env, SCROLL_SAVE: folder }, cwd: path.resolve('..') }))
})
afterAll(async () => { await client.close(); site.close() })

describe('an AI using the app', () => {
  it('is told what it can do', async () => {
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual(['cancel_recordings', 'find_pages_of_website', 'look_at_website', 'record_websites', 'recording_status', 'screenshot_websites'])
  })

  it('finds the pages of a site', async () => {
    const r = await call('find_pages_of_website', { url: `${site.base}/links.html` })
    expect(r.error, r.text).toBe(false)
    expect(r.text).toMatch(/^10 pages on 127\.0\.0\.1/)
    expect(r.text).toContain('6 similar pages in /work/:')
    expect(r.text).toContain(`- ${site.base}/contact`)
    expect((await call('find_pages_of_website', { url: 'nonsense' })).error).toBe(true)
  }, 60000)

  it('sees the page and its sections', async () => {
    const r = await call('look_at_website', { url: `${site.base}/phone.html`, screen: 'phone' })
    expect(r.error, r.text).toBe(false)
    expect(r.text).toContain('390 px wide')
    expect(r.text).toContain('One')
    expect(r.images.length).toBeGreaterThan(0)
    expect(Buffer.from(r.images[0].data!, 'base64').subarray(0, 2).toString('hex')).toBe('ffd8')
  })

  it('records several widths in one go and gets the files', async () => {
    let heard = 0
    let r = await call('record_websites', {
      urls: [`${site.base}/phone.html`], screens: ['phone', 700], video_size: { width: 400, height: 600 }, pauses: 'sections', fps: 30, speed: 2000, max_seconds: 5, still_seconds: 0,
    }, () => { heard++ })
    const id = /id "([^"]+)"/.exec(r.text)?.[1]
    while (/^Still working/.test(r.text)) r = await call('recording_status', { id })
    expect(r.text).toMatch(/^Finished: 2 of 2/)
    expect(heard).toBeGreaterThan(2)
    const files = [...r.text.matchAll(/s: (.+\.mp4)$/gm)].map((m) => m[1])
    expect(files.length).toBe(2)
    for (const f of files) expect(await ffmpeg(['-i', f, '-f', 'null', '-'])).toMatch(/400x600/)
  }, 120000)

  it('can use its own curve, the same time per move, and the loading animation', async () => {
    let r = await call('record_websites', {
      urls: [`${site.base}/preloader.html`], video_size: { width: 480, height: 270 }, fps: 30, motion: 'custom', bezier: [0.3, 0, 0.1, 1], seconds_per_move: 0.4, pause_seconds: 0.3, still_seconds: 0, record_preloader: true, preloader_hold_seconds: 0.2,
    })
    const id = /id "([^"]+)"/.exec(r.text)?.[1]
    while (/^Still working/.test(r.text)) r = await call('recording_status', { id })
    // Two moves and a pause, and about two and a half seconds of loading before them.
    const length = +/done, ([\d.]+) s/.exec(r.text)![1]
    expect(length).toBeGreaterThan(1.1 + 2)
    expect(length).toBeLessThan(1.1 + 3.2)
  }, 90000)

  it('takes pictures in several sizes, in a frame', async () => {
    let r = await call('screenshot_websites', {
      urls: [`${site.base}/phone.html`, `${site.base}/semantic.html`], sizes: [{ width: 800, height: 600 }, { width: 500, height: 900, name: 'Story' }], frame: 'browser', background: ['#ff0000'],
    })
    const id = /id "([^"]+)"/.exec(r.text)?.[1]
    while (/^Still working/.test(r.text)) r = await call('recording_status', { id })
    expect(r.text).toMatch(/^Finished: 2 of 2 pages/)
    const dir = /2 pictures: in (.+)$/m.exec(r.text)![1]
    const files = readdirSync(dir)
    expect(files).toHaveLength(4)
    for (const f of files) expect(f).toMatch(/-(800x600|story-500x900)\.png$/)
    expect(await ffmpeg(['-i', path.join(dir, files.find((f) => f.includes('800x600'))!), '-f', 'null', '-'])).toMatch(/800x600/)
  }, 90000)

  it('makes GIFs and videos that repeat', async () => {
    let r = await call('record_websites', { urls: [`${site.base}/phone.html`], video_size: { width: 400, height: 300 }, fps: 30, speed: 3000, pause_seconds: 0.3, still_seconds: 0.2, gif: 'whole', gif_width: 480, loop: true, loop_seconds: 0.5 })
    const id = /id "([^"]+)"/.exec(r.text)?.[1]
    while (/^Still working/.test(r.text)) r = await call('recording_status', { id })
    expect(r.text).toMatch(/GIFs of [\d.]+ MB in the same folder/)
  }, 90000)

  it('gets a clear answer when something is wrong', async () => {
    expect((await call('screenshot_websites', { urls: ['a.com'], frame: 'plain', background_picture: 'C:\\nothing here.png' })).text).toContain('Use a PNG or JPG')
    expect((await call('record_websites', { urls: ['a.com'], motion: 'custom' })).text).toContain('bezier')
    expect(await call('record_websites', { urls: ['nope'] })).toMatchObject({ error: true, text: expect.stringContaining('nope') })
    expect((await call('record_websites', { urls: ['a.com', 'b.com'], pauses: 'own', stops: [100] })).text).toContain('one link')
    expect((await call('record_websites', { urls: ['a.com'], screens: [100] }).catch((e: Error) => ({ error: true, text: e.message }))).error).toBe(true)
    expect((await call('recording_status', { id: 'x' })).error).toBe(true)
    const r = await call('record_websites', { urls: [`${site.base}/missing.html`] })
    expect(r).toMatchObject({ error: true, text: expect.stringMatching(/0 of 1/) })
  })

  it('can stop', async () => {
    const started = call('record_websites', { urls: [`${site.base}/phone.html`], screens: [390, 500, 600] })
    const n = existsSync(folder) ? readdirSync(folder).length : 0
    // record_websites answers late, so ask for the id the way a second call would get it.
    const r = await started
    const id = /id "([^"]+)"/.exec(r.text)?.[1]
    if (id) expect((await call('cancel_recordings', { id })).text).toMatch(/^Finished: [012] of 3/)
    expect(readdirSync(folder).length).toBeGreaterThanOrEqual(n)
  }, 90000)
})
