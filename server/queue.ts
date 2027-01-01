import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { JobState } from '../shared/api'
import type { QueueItem, QueueState } from '../shared/queue'
import { cleanSettings } from '../shared/settings'
import { MAX_OWN_STOPS, shapeOf, shotsOf, timelineFor, viewOf, type Section, type Settings } from '../shared/timeline'
import { LostFrame, PageError } from './chrome'
import { drawCover } from './cover'
import { cut, finishPicture, gif, join } from './encode'
import { renderVideo, scout } from './record'
import { saveFolder, tryFolder } from './folder'
import { batchName, keep, keepShots, pageName, shotName, siteName } from './save'
import { explain, rendering, TMP } from './sessions'
import { takeShots } from './shots'

/** What is known about a page that was opened before, so it doesn't have to be measured again. */
export interface Measured { height: number; sections: Section[]; at: number }
export interface Order { url: string; settings: Settings; own?: number[]; page?: Measured }
type Item = QueueItem & { page?: Measured }

/** After this long, the page may have changed. */
const FRESH = 3600_000
/** Without pauses, there are no sections to tell apart. */
const wantsExtras = (s: Settings) => s.output === 'video' && ((s.pauseMode !== 'none' && (s.clips || s.pictures !== 'none' || s.gif !== 'none')) || s.gif === 'whole' || s.gif === 'both')
const sizeOf = (f: string): number => { const s = statSync(f); return s.isDirectory() ? readdirSync(f).reduce((n, x) => n + sizeOf(path.join(f, x)), 0) : s.size }
const WAITING: JobState = { status: 'waiting', progress: 0 }

/** Videos to be made, one after the other. One that fails doesn't stop the rest. */
export class Queue {
  readonly id = randomUUID()
  items: Item[] = []
  live?: Buffer
  running = false
  private at: Item | null = null
  /** The folder with all batches, as it was when this run began. */
  private root = ''
  private batch = ''
  private stopping = new AbortController()
  /** Stops only the video that is being made. */
  private skipping = new AbortController()
  private took: number[] = []
  private began = 0
  /** Lets waiting callers know that something changed. */
  private listeners = new Set<() => void>()
  private file = ''
  private get dir() { return path.join(TMP, 'queue', this.id) }

  /** From here on the queue is kept in this file, and what was in it comes back. */
  open(file: string) {
    this.file = file
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as Item[]
      // A video that was being made when the app closed starts again.
      this.items = saved.filter((i) => i.id && i.url && i.settings)
        // Made by an older version, it may not know every setting.
        .map((i) => ({ ...i, settings: cleanSettings(i.settings) }))
        .map((i) => (i.state.status === 'done' || i.state.status === 'error' ? i : { ...i, state: { ...WAITING } }))
      // Made before the folder could be chosen, when a video was always next to its extras.
      const old = this.items.filter((i) => i.state.status === 'done' && !i.file && i.batch && i.name)
      for (const i of old) {
        i.folder = path.join(saveFolder(), i.batch!)
        i.file = path.join(i.folder, `${i.name}.mp4`)
      }
      if (old.length) this.save()
    } catch {
      // The first time there is none.
    }
  }
  private save() {
    if (!this.file) return
    try {
      writeFileSync(`${this.file}.new`, JSON.stringify(this.items))
      renameSync(`${this.file}.new`, this.file)
    } catch (e) {
      console.error(e)
    }
  }

  private tell() { for (const l of this.listeners) l() }
  private set(item: Item, state: JobState) {
    item.state = state
    this.tell()
  }

  /** With `instead`, the first one takes the place of that video, unless it's already being made. */
  add(orders: Order[], instead = '') {
    const added = orders.map((o): Item => {
      const { width, height } = shapeOf(o.settings)
      const own = (o.own ?? []).slice(0, MAX_OWN_STOPS)
      return {
        id: randomUUID(), url: o.url, settings: o.settings, own, width, height, state: { ...WAITING }, page: o.page,
        duration: o.page && o.settings.output === 'video' ? timelineFor(o.settings, o.page, own).duration : undefined,
      }
    })
    const old = this.items.findIndex((i) => i.id === instead && i !== this.at && i.state.status !== 'done')
    if (old >= 0) this.items.splice(old, 1, ...added)
    else this.items.push(...added)
    this.save()
    return added
  }

  /** Takes a video out. If it's being made, it stops and the next one begins. */
  remove(id: string) {
    const item = this.items.find((i) => i.id === id)
    if (!item) return
    this.items = this.items.filter((i) => i !== item)
    if (item === this.at) this.skipping.abort()
    this.save()
    this.tell()
  }
  /** Files that were made stay where they are. */
  clear(what: 'done' | 'all') {
    this.items = this.items.filter((i) => i === this.at || (what === 'done' && i.state.status !== 'done'))
    this.save()
    this.tell()
  }

  /** Makes everything that is waiting, also what is added meanwhile. Throws if nothing can be saved. */
  start(again = false) {
    if (again) for (const i of this.items) if (i.state.status === 'error') i.state = { ...WAITING }
    if (this.running || !this.next()) return
    this.root = saveFolder()
    try {
      tryFolder(this.root)
    } catch {
      throw new PageError(`Nothing can be saved in ${this.root}. Check that its drive is connected, or choose another folder.`)
    }
    this.running = true
    this.batch = batchName(this.root)
    // Going on after a stop or a failure adds to the folder it began with.
    for (const i of this.items) if (i.state.status === 'waiting') i.batch ??= this.batch
    this.took = []
    void this.run()
  }
  /** Stops the video being made. It and the ones after it stay in the queue. */
  stop() { this.stopping.abort() }

  private next() { return this.items.find((i) => i.state.status === 'waiting') }

  private async run() {
    this.stopping = new AbortController()
    const stop = this.stopping.signal
    for (let item; !stop.aborted && (item = this.next());) {
      this.skipping = new AbortController()
      const signal = AbortSignal.any([stop, this.skipping.signal])
      this.at = item
      try {
        await rendering.run(async () => {
          this.began = performance.now()
          await this.make(item, signal).catch((e) => {
            // Something that went wrong by accident gets a second chance.
            if (signal.aborted || (e instanceof PageError && !(e instanceof LostFrame))) throw e
            return this.make(item, signal)
          })
          item.took = (performance.now() - this.began) / 1000
          this.took.push(item.took)
        }, signal)
      } catch (e) {
        // Whatever changed about the page since it was measured, the next try finds out.
        delete item.page
        this.set(item, signal.aborted ? { ...WAITING } : { status: 'error', progress: 0, error: explain(e) })
      }
      this.at = null
      this.live = undefined
      this.save()
    }
    this.running = false
    try { rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { /* Emptied at the next start. */ }
    this.tell()
  }

  /** Pictures only. */
  private async shoot(item: Item, signal: AbortSignal) {
    const s = item.settings
    let live = item.state.live ?? 0
    let progress = 0
    let pictures = 0
    let aspect: number | undefined
    const began = performance.now()
    const tell = () => {
      const spent = (performance.now() - began) / 1000
      this.set(item, { status: 'recording', progress, frame: pictures, live, aspect, secondsLeft: progress > 0.15 ? (spent / progress) * (1 - progress) : undefined })
    }
    rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    mkdirSync(this.dir, { recursive: true })
    this.set(item, { status: 'opening', progress: 0, live })
    const taken = await takeShots({
      url: item.url, settings: s, dir: this.dir, signal,
      onLook: (jpeg, a) => { this.live = jpeg; live++; aspect = a; tell() },
      onProgress: (p, n) => { progress = p; pictures = n; if (p || n) tell() },
    })
    signal.throwIfAborted()
    item.batch ??= this.batch
    const folder = path.join(this.root, item.batch)
    const several = this.items.some((i) => i !== item && (i.folder ?? path.join(this.root, i.batch ?? this.batch)) === folder && i.settings.output === 'sections' && pageName(i.url) === pageName(item.url))
    const file = keepShots(taken, folder, item.url, s, several)
    Object.assign(item, { folder, file, name: path.basename(file), shots: pictures })
    this.set(item, { status: 'done', progress: 1, bytes: taken.flatMap((t) => t.shots).reduce((n, x) => n + statSync(x.file).size, 0) })
  }

  private async make(item: Item, signal: AbortSignal) {
    const s = item.settings
    if (s.output !== 'video') return this.shoot(item, signal)
    const shape = shapeOf(s)
    const view = viewOf(shape.view)!
    const aspect = view.height / view.width
    let pictures = item.state.live ?? 0
    let shown = 0
    const show = (jpeg?: Buffer) => {
      if (!jpeg || performance.now() - shown < 700) return
      shown = performance.now()
      this.live = jpeg
      pictures++
    }
    rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    const extras = path.join(this.dir, 'extras')
    mkdirSync(this.dir, { recursive: true })
    this.set(item, { status: 'opening', progress: 0, live: pictures, aspect })
    let page = item.page
    if (!page || Date.now() - page.at > FRESH) {
      const seen = await scout(item.url, shape.view, this.dir, signal, false, (_scan, jpeg) => {
        show(jpeg)
        if (item.state.status === 'opening') this.set(item, { status: 'opening', progress: 0, live: pictures, aspect })
      })
      await seen.photo
      page = { height: seen.height, sections: seen.sections, at: Date.now() }
    }
    const timeline = timelineFor(s, page, item.own)
    item.duration = timeline.duration

    // Each section on its own, out of the same recording. A page too short for pauses
    // has pictures of its top and its end, but a clip would be the whole video again.
    const paused = timeline.stops.length > 0
    const shots = wantsExtras(s) && s.pauseMode !== 'none' ? shotsOf(timeline, s.fps, page.sections) : []
    const named = shots.map((x, i) => ({ ...x, name: shotName(i, x.label) }))
    const clips = s.clips && paused ? named.filter((x) => x.to - x.from >= s.fps * 0.3) : []
    const photos = new Map(s.pictures === 'none' ? [] : named.map((x) => [x.to - 1, path.join(this.dir, `${x.name}.png`)]))
    if (clips.length) mkdirSync(path.join(extras, 'clips'), { recursive: true })
    if (photos.size) mkdirSync(path.join(extras, 'pictures'), { recursive: true })

    const cover = s.frame === 'none' ? undefined : await drawCover(s, shape, new URL(item.url).hostname.replace(/^www\./, ''), path.join(this.dir, 'cover.png'))

    let file = path.join(this.dir, 'video.mp4')
    const intro = s.preloader ? { file: path.join(this.dir, 'intro.mp4'), hold: s.preloaderHold } : undefined
    let started = 0
    const { introFrames } = await renderVideo({
      url: item.url, format: shape, fps: s.fps, timeline, sections: page.sections, file, intro, cover, signal, onFrame: (jpeg) => { show(jpeg); if (item.state.status === 'opening') this.set(item, { status: 'opening', progress: 0, live: pictures, aspect }) },
      cuts: [...new Set(clips.flatMap((x) => [x.from, x.to]))].sort((a, b) => a - b),
      pictures: photos,
      onProgress: (status, done, total) => {
        if (done === 1) started = performance.now()
        const secondsLeft = done > 15 ? ((performance.now() - started) / (done - 1)) * (total - done) / 1000 : undefined
        this.set(item, { status, progress: done / total, secondsLeft, frame: done, frames: total, live: pictures, aspect })
      },
    })
    for (const raw of photos.values()) await finishPicture(raw, path.join(extras, 'pictures', `${path.basename(raw, '.png')}.${s.pictures}`), { ...shape, cover: cover ? { file: cover, page: shape.page } : undefined }, signal)
    for (const x of clips) await cut(file, s.fps, x.from, x.to, path.join(extras, 'clips', `${x.name}.mp4`), signal)
    if (intro) {
      const whole = path.join(this.dir, 'whole.mp4')
      await join([intro.file, file], whole, signal)
      file = whole
      item.duration += introFrames / s.fps
    }
    const gifs = path.join(extras, 'gifs')
    const gifsBegan = performance.now()
    if (s.gif !== 'none' && (shots.length || s.gif !== 'clips')) {
      mkdirSync(gifs, { recursive: true })
      const size = { width: s.gifWidth, fps: s.gifFps }
      const main = path.join(this.dir, 'video.mp4')
      if (s.gif !== 'whole' && paused) for (const x of named) if (x.to - x.from >= s.fps * 0.3) await gif(main, path.join(gifs, `${x.name}.gif`), { ...size, part: { from: x.from, to: x.to, fps: s.fps } }, signal)
      if (s.gif !== 'clips') await gif(file, path.join(gifs, `${siteName(item.url)}.gif`), size, signal)
      item.gifBytes = sizeOf(gifs)
      item.gifTook = (performance.now() - gifsBegan) / 1000
    }
    signal.throwIfAborted()
    const { size: bytes } = statSync(file)
    item.batch ??= this.batch
    const folder = path.join(this.root, item.batch)
    const several = this.items.some((i) => i !== item && (i.folder ?? path.join(this.root, i.batch ?? this.batch)) === folder && wantsExtras(i.settings) && pageName(i.url) === pageName(item.url))
    Object.assign(item, { folder, ...keep(file, wantsExtras(s) ? extras : null, folder, item.url, s, several) })
    item.shots = paused && shots.length ? shots.length : undefined
    this.set(item, { status: 'done', progress: 1, bytes, frames: (item.state.frames ?? 0) + introFrames })
  }

  /** Resolves when nothing is being made any more, or after `ms`. `tell` hears about every change. */
  wait(ms: number, tell?: () => void) {
    return new Promise<void>((ok) => {
      const end = () => { clearTimeout(timer); this.listeners.delete(hear); ok() }
      const hear = () => { tell?.(); if (!this.running) end() }
      const timer = setTimeout(end, ms)
      this.listeners.add(hear)
      if (!this.running) end()
    })
  }

  state(): QueueState {
    const waiting = this.items.filter((i) => i.state.status === 'waiting' && i !== this.at).length
    let secondsLeft: number | undefined
    if (this.at) {
      const each = this.took.length ? this.took.reduce((a, b) => a + b, 0) / this.took.length : undefined
      const spent = (performance.now() - this.began) / 1000
      const current = this.at.state.secondsLeft ?? (each === undefined ? undefined : Math.max(5, each - spent))
      // Until one is finished, the first one stands for the rest.
      const typical = each ?? (current === undefined ? undefined : spent + current)
      if (current !== undefined && typical !== undefined) secondsLeft = current + waiting * typical
    }
    return {
      folder: saveFolder(), running: this.running, at: this.at?.id ?? null, secondsLeft,
      items: this.items.map(({ page: _, ...i }) => i),
    }
  }
}

/** The queue of the app. */
export const queue = new Queue()
/** Every request of an AI gets a queue of its own. */
export const queues = new Map<string, Queue>()

export function startQueue(orders: Order[]) {
  const q = new Queue()
  queues.set(q.id, q)
  q.add(orders)
  q.start()
  return q
}
