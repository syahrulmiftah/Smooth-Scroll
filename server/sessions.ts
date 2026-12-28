import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import {
  FORMATS, MAX_OWN_STOPS, timelineFor, type Aspect, type Section, type Settings,
} from '../shared/timeline'
import type { JobState, PageState, ViewState } from '../shared/api'
import { PageError, ROOT } from './chrome'
import { recordPreview, renderVideo, scout, type PreviewInfo } from './record'

const TMP = path.join(ROOT, '.tmp')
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
const browsing = new Gate(2)
const rendering = new Gate(1)

const explain = (e: unknown) => {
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
}

export class PageSession {
  readonly id = randomUUID()
  readonly dir = path.join(TMP, this.id)
  readonly views = new Map<Aspect, View>()
  readonly stop = new AbortController()
  used = Date.now()
  title = ''
  constructor(readonly url: string) {
    mkdirSync(this.dir, { recursive: true })
  }

  /** Measure the page and record its preview for one shape of video. */
  view(aspect: Aspect): View {
    const had = this.views.get(aspect)
    if (had && had.state.status !== 'error') return had
    const dir = path.join(this.dir, aspect)
    mkdirSync(dir, { recursive: true })
    const v: View = { dir, state: { status: 'opening', progress: 0 }, sections: [], height: 0, measured: Promise.resolve(), photo: Promise.resolve() }
    this.views.set(aspect, v)
    const { signal } = this.stop
    let info: PreviewInfo | null = null
    let photo = false
    const publish = () => {
      if (v.state.status === 'error') return
      v.state = {
        status: info ? 'ready' : v.height ? 'recording' : 'opening',
        progress: v.state.progress,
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
        const r = await scout(this.url, aspect, dir, signal)
        v.height = r.height
        v.sections = r.sections
        this.title = r.title
        publish()
        ok()
        await r.photo
        photo = true
        publish()
      }, signal).catch(no)
    })
    v.measured.catch(fail)
    browsing.run(() => recordPreview(this.url, aspect, path.join(dir, 'preview.mp4'), (p) => {
      v.state.progress = p
    }, signal), signal).then((r) => { info = r; publish() }).catch(fail)
    return v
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

export function openPage(url: string, aspect: Aspect) {
  const p = new PageSession(url)
  pages.set(p.id, p)
  p.view(aspect)
  return p
}

/* ----------------------------------------------------------------- renders */

export class Job {
  readonly id = randomUUID()
  readonly dir = path.join(TMP, 'jobs', this.id)
  readonly file = path.join(this.dir, 'video.mp4')
  readonly name: string
  readonly pageId: string
  readonly stop = new AbortController()
  state: JobState = { status: 'waiting', progress: 0 }
  finished = 0

  constructor(page: PageSession, settings: Settings, own: number[]) {
    this.pageId = page.id
    const f = FORMATS[settings.format]
    this.name = `${new URL(page.url).hostname.replace(/^www\./, '')}-scroll-${f.id}-${settings.fps}fps.mp4`
    mkdirSync(this.dir, { recursive: true })
    void this.run(page, settings, own)
  }

  private async run(page: PageSession, s: Settings, own: number[]) {
    const { signal } = this.stop
    try {
      await rendering.run(async () => {
        const view = page.view(FORMATS[s.format].aspect)
        await view.measured
        signal.throwIfAborted()
        const timeline = timelineFor(s, view, own.slice(0, MAX_OWN_STOPS))
        let started = 0
        await renderVideo({
          url: page.url, format: s.format, fps: s.fps, timeline, sections: view.sections, file: this.file, signal,
          onProgress: (phase, done, total) => {
            if (done === 1) started = performance.now()
            const left = done > 15 ? ((performance.now() - started) / (done - 1)) * (total - done) / 1000 : undefined
            this.state = { status: phase, progress: done / total, secondsLeft: left }
          },
        })
      }, signal)
      this.state = { status: 'done', progress: 1, bytes: statSync(this.file).size }
    } catch (e) {
      this.state = signal.aborted ? { status: 'cancelled', progress: 0 } : { status: 'error', progress: 0, error: explain(e) }
    }
    this.finished = Date.now()
  }

  remove() {
    this.stop.abort()
    setTimeout(() => rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }), 1500).unref()
  }
}

export const jobs = new Map<string, Job>()

/* ------------------------------------------------------------------ upkeep */

/** Everything in .tmp is made by this app and can be made again. */
export function startUpkeep() {
  rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  setInterval(() => {
    const now = Date.now()
    for (const [id, j] of jobs) if (j.finished && now - j.finished > HOUR) { j.remove(); jobs.delete(id) }
    for (const [id, p] of pages) if (now - p.used > HOUR) { p.close(); pages.delete(id) }
  }, 60_000).unref()
}

export function closeAll() {
  for (const j of jobs.values()) j.stop.abort()
  for (const p of pages.values()) p.stop.abort()
}
