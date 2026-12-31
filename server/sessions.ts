import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import type { Section, ViewKey } from '../shared/timeline'
import type { PageState, Scan, ViewState } from '../shared/api'
import { DATA, PageError } from './chrome'
import { queue, queues, type Measured } from './queue'
import { recordPreview, scout, type PreviewInfo } from './record'

/** Emptied at every start. The AI connection runs next to the app, so it has a folder of its own. */
export const TMP = process.env.SCROLL_TMP || path.join(DATA, '.tmp')
const HOUR = 3600_000

/** Lets only so many jobs run at once; the rest wait their turn. */
class Gate {
  private waiting: (() => void)[] = []
  private free: number
  constructor(slots: number) { this.free = slots }
  async run<T>(job: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (this.free > 0) this.free--
    else await new Promise<void>((ok, fail) => {
      const go = () => ok()
      this.waiting.push(go)
      signal?.addEventListener('abort', () => {
        const i = this.waiting.indexOf(go)
        if (i >= 0) { this.waiting.splice(i, 1); fail(signal.reason) }
      }, { once: true })
    })
    try {
      return await job()
    } finally {
      const next = this.waiting.shift()
      if (next) next()
      else this.free++
    }
  }
}
export const browsing = new Gate(2)
export const rendering = new Gate(1)

export const explain = (e: unknown) => {
  if (e instanceof PageError) return e.message
  console.error(e)
  return 'Something went wrong while opening the page. Try loading it again.'
}

/* ------------------------------------------------------------------- pages */

interface View {
  dir: string
  state: ViewState
  sections: Section[]
  height: number
  measured: Promise<void>
  photo: Promise<void>
  /** When it was measured. */
  at: number
  stop: AbortController
  /** The newest small picture of the page being read. */
  live?: Buffer
}

export class PageSession {
  readonly id = randomUUID()
  readonly dir = path.join(TMP, this.id)
  readonly views = new Map<ViewKey, View>()
  private made = 0
  readonly stop = new AbortController()
  used = Date.now()
  title = ''
  constructor(readonly url: string) {
    mkdirSync(this.dir, { recursive: true })
  }

  /** Measure the page and record its preview for one shape of video. */
  view(key: ViewKey): View {
    const had = this.views.get(key)
    if (had && had.state.status !== 'error') return had
    const dir = path.join(this.dir, `${key}-${++this.made}`)
    mkdirSync(dir, { recursive: true })
    const stop = new AbortController()
    const v: View = {
      dir, state: { status: 'opening', progress: 0 }, sections: [], height: 0, measured: Promise.resolve(), photo: Promise.resolve(), at: 0, stop,
    }
    this.views.set(key, v)
    const signal = AbortSignal.any([this.stop.signal, stop.signal])
    let scan: Scan = { phase: 'waiting', progress: 0, found: 0, live: 0 }
    const tell = (s: Omit<Scan, 'live'>, live?: Buffer) => {
      if (live) v.live = live
      scan = { ...s, live: scan.live + (live ? 1 : 0) }
      if (v.state.status !== 'error') v.state.scan = scan
    }
    tell(scan)
    let info: PreviewInfo | null = null
    let photo = false
    const publish = () => {
      if (v.state.status === 'error') return
      v.state = {
        status: info ? 'ready' : v.height ? 'recording' : 'opening',
        progress: v.state.progress,
        scan,
        height: v.height || undefined,
        sections: v.height ? v.sections : undefined,
        preview: info && v.height ? info : undefined,
        photo,
      }
      if (info && !v.height) v.state.status = 'opening'
    }
    const fail = (e: unknown) => {
      if (!signal.aborted && v.state.status !== 'error') v.state = { status: 'error', progress: 0, error: explain(e) }
    }
    v.measured = new Promise((ok, no) => {
      v.photo = browsing.run(async () => {
        const r = await scout(this.url, key, dir, signal, true, tell)
        v.height = r.height
        v.sections = r.sections
        v.at = Date.now()
        this.title = r.title
        publish()
        ok()
        await r.photo
        photo = true
        publish()
      }, signal).catch(no)
    })
    v.measured.catch(fail)
    browsing.run(() => recordPreview(this.url, key, path.join(dir, 'preview.mp4'), (p) => {
      v.state.progress = p
    }, signal), signal).then((r) => { info = r; publish() }).catch(fail)
    return v
  }

  /** Give up on half-made views nobody is looking at any more. */
  focus(key: ViewKey) {
    for (const [k, v] of this.views) {
      if (k === key || v.state.status === 'ready' || v.state.status === 'error') continue
      v.stop.abort()
      this.views.delete(k)
    }
    return this.view(key)
  }

  /** What is known about the page in this shape, if anything. */
  measured(key: ViewKey): Measured | undefined {
    const v = this.views.get(key)
    return v?.height ? { height: v.height, sections: v.sections, at: v.at } : undefined
  }

  state(): PageState {
    return { id: this.id, url: this.url, title: this.title, views: Object.fromEntries([...this.views].map(([k, v]) => [k, v.state])) }
  }

  close() {
    this.stop.abort()
    setTimeout(() => rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }), 1500).unref()
  }
}

export const pages = new Map<string, PageSession>()

export function openPage(url: string, key: ViewKey) {
  const p = new PageSession(url)
  pages.set(p.id, p)
  p.view(key)
  return p
}

/* ------------------------------------------------------------------ upkeep */

/** Everything in .tmp is made by this app and can be made again. */
export function startUpkeep() {
  rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  setInterval(() => {
    const now = Date.now()
    for (const [id, p] of pages) if (now - p.used > HOUR) { p.close(); pages.delete(id) }
  }, 60_000).unref()
}

export function closeAll() {
  for (const q of [queue, ...queues.values()]) q.stop()
  for (const p of pages.values()) p.stop.abort()
}
