import { readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { afterAll } from 'vitest'
import type { QueueState } from '../shared/queue'
import { servePages } from './serve'

/** The app's queue, saving into a folder of its own, with test pages to record. */
export async function openQueue(name: string) {
  const folder = path.resolve('.work', name)
  process.env.SCROLL_SAVE = folder
  rmSync(folder, { recursive: true, force: true })
  const { app } = await import('../server/app')
  const { closeAll } = await import('../server/sessions')
  const { ffmpeg } = await import('../server/encode')
  const site = await servePages()
  afterAll(() => { closeAll(); site.close() })

  const ask = async (url: string, method = 'GET', body?: object) => {
    const r = await app.request(`http://127.0.0.1:4317${url}`, { method, body: body && JSON.stringify(body), headers: { host: '127.0.0.1:4317' } })
    return { status: r.status, body: await r.json() as QueueState & { error?: string } }
  }
  const until = async (when: (q: QueueState) => boolean) => {
    for (;;) {
      const { body } = await ask('/api/queue')
      if (when(body)) return body
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  return {
    site, folder, ask, until, ffmpeg,
    links: (body: object) => ask('/api/queue/links', 'POST', body),
    start: (again = false) => ask('/api/queue/start', 'POST', { again }),
    finish: () => until((q) => !q.running),
    files: (batch: string) => readdirSync(path.join(folder, batch)).sort(),
  }
}
