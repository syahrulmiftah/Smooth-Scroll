import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import type { BulkItem, BulkState } from '../shared/bulk'
import type { JobState } from '../shared/api'
import { MAX_OWN_STOPS, shapeOf, timelineFor, type Settings } from '../shared/timeline'
import { LostFrame, PageError } from './chrome'
import { renderVideo, scout } from './record'
import { keep, saveFolder, videoName } from './save'
import { explain, rendering, TMP } from './sessions'

export interface Order { url: string; settings: Settings; own?: number[] }

/** Many videos, made one after the other. One that fails doesn't stop the rest. */
export class Bulk {
  readonly id = randomUUID()
  readonly dir = path.join(TMP, 'bulk', this.id)
  readonly items: BulkItem[]
  readonly folder = saveFolder()
  live?: Buffer
  finished = 0
  private at = -1
  private stop = new AbortController()
  private took: number[] = []
  private began = 0
  /** Lets waiting callers know that something changed. */
  private listeners = new Set<() => void>()

  constructor(readonly orders: Order[]) {
    this.items = orders.map((o) => {
      const { width, height } = shapeOf(o.settings)
      return { url: o.url, screen: o.settings.screen, width, height, state: { status: 'waiting', progress: 0 } }
    })
    void this.run()
  }

  private set(item: BulkItem, state: JobState) {
    item.state = state
    for (const l of this.listeners) l()
  }

  private async run() {
    this.finished = 0
    this.stop = new AbortController()
    const { signal } = this.stop
    for (const [i, item] of this.items.entries()) {
      if (item.state.status !== 'waiting') continue
      if (signal.aborted) { this.set(item, { status: 'cancelled', progress: 0 }); continue }
      try {
        await rendering.run(async () => {
          this.at = i
          this.began = performance.now()
          await this.make(item, this.orders[i], signal).catch((e) => {
            // Something that went wrong by accident gets a second chance.
            if (signal.aborted || (e instanceof PageError && !(e instanceof LostFrame))) throw e
            return this.make(item, this.orders[i], signal)
          })
          this.took.push((performance.now() - this.began) / 1000)
        }, signal)
      } catch (e) {
        this.set(item, signal.aborted ? { status: 'cancelled', progress: 0 } : { status: 'error', progress: 0, error: explain(e) })
      }
      this.live = undefined
    }
    this.at = -1
    this.finished = Date.now()
    rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    for (const l of this.listeners) l()
  }

  private async make(item: BulkItem, o: Order, signal: AbortSignal) {
    const s = o.settings
    const shape = shapeOf(s)
    let pictures = item.state.live ?? 0
    let shown = 0
    const show = (jpeg?: Buffer) => {
      if (!jpeg || performance.now() - shown < 700) return
      shown = performance.now()
      this.live = jpeg
      pictures++
    }
    rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    mkdirSync(this.dir, { recursive: true })
    this.set(item, { status: 'opening', progress: 0, live: pictures })
    const page = await scout(o.url, shape.view, this.dir, signal, false, (_scan, jpeg) => {
      show(jpeg)
      if (item.state.status === 'opening') this.set(item, { status: 'opening', progress: 0, live: pictures })
    })
    await page.photo
    const timeline = timelineFor(s, page, (o.own ?? []).slice(0, MAX_OWN_STOPS))
    item.duration = timeline.duration
    const file = path.join(this.dir, 'video.mp4')
    let started = 0
    await renderVideo({
      url: o.url, format: shape, fps: s.fps, timeline, sections: page.sections, file, signal, onFrame: show,
      onProgress: (status, done, total) => {
        if (done === 1) started = performance.now()
        const secondsLeft = done > 15 ? ((performance.now() - started) / (done - 1)) * (total - done) / 1000 : undefined
        this.set(item, { status, progress: done / total, secondsLeft, frame: done, frames: total, live: pictures })
      },
    })
    const { size: bytes } = statSync(file)
    item.name = path.basename(keep(file, videoName(o.url, s, true)))
    this.set(item, { status: 'done', progress: 1, bytes })
  }

  /** Stops the video being made and everything after it. Finished videos stay. */
  cancel() { this.stop.abort() }

  /** Tries everything again that failed or was stopped. */
  retry() {
    if (!this.finished) return
    for (const i of this.items) if (i.state.status === 'error' || i.state.status === 'cancelled') i.state = { status: 'waiting', progress: 0 }
    void this.run()
  }

  /** Resolves when all is done, or after `ms`. `tell` hears about every change. */
  wait(ms: number, tell?: () => void) {
    return new Promise<void>((ok) => {
      const end = () => { clearTimeout(timer); this.listeners.delete(hear); ok() }
      const hear = () => { tell?.(); if (this.finished) end() }
      const timer = setTimeout(end, ms)
      this.listeners.add(hear)
      if (this.finished) end()
    })
  }

  state(): BulkState {
    const waiting = this.items.filter((i) => i.state.status === 'waiting').length
    const now = this.items[this.at]
    let secondsLeft: number | undefined
    if (now && !this.finished) {
      const each = this.took.length ? this.took.reduce((a, b) => a + b, 0) / this.took.length : undefined
      const spent = (performance.now() - this.began) / 1000
      const current = now.state.secondsLeft ?? (each === undefined ? undefined : Math.max(5, each - spent))
      // Until one is finished, the first one stands for the rest.
      const typical = each ?? (current === undefined ? undefined : spent + current)
      if (current !== undefined && typical !== undefined) secondsLeft = current + waiting * typical
    }
    return {
      id: this.id, folder: this.folder, running: !this.finished, at: this.at, secondsLeft, items: this.items,
      fps: this.orders[Math.max(0, this.at)].settings.fps,
    }
  }
}

export const bulks = new Map<string, Bulk>()

export function startBulk(orders: Order[]) {
  const b = new Bulk(orders)
  bulks.set(b.id, b)
  return b
}
