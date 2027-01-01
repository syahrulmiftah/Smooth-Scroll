import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type FormEvent, type Ref } from 'react'
import { Link2, ListPlus, Loader2, MapPinPlus, Pause, Play, Save } from 'lucide-react'
import { toast } from 'sonner'
import type { PageState } from '../../shared/api'
import type { QueueItem, QueueState } from '../../shared/queue'
import {
  buildTimeline, DEFAULTS, MAX_OWN_STOPS, PAGE_WIDTH, pageEndFor, placesOf, positionAt, sectionStops, shapeFor, shapeOf, timelineFor, viewOf,
  type Settings, type Timeline,
} from '../../shared/timeline'
import { PageMap, type Marker } from './page-map'
import { Preview } from './preview'
import { SettingsPanel } from './settings-panel'
import { MakePanel, ShotsBar } from './shots-panel'
import { TimelineChart } from './timeline-chart'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, save } from '@/lib/client'
import { t, translate } from '@/lib/i18n'
import { player, usePlaying, useTime } from '@/lib/player'
import { lastUrl, loadTime, shotSpeed, speed } from '@/lib/storage'
import { about, count, secs, size } from '@/lib/utils-format'
import { cn } from '@/lib/utils'

export interface OwnStop { id: number; y: number }
let nextId = 1
const own = (y: number): OwnStop => ({ id: nextId++, y })

/** Typical bytes per second of video, from real renders. */
const BYTES: Record<string, number> = { '1080p': 1_200_000, '4k': 1_600_000, '9x16': 700_000, '1x1': 600_000 }

/** The moment in the video closest to a scroll position. */
function timeAt(tl: Timeline, y: number) {
  let best = 0
  let gap = Infinity
  // Not on the way back to the top.
  const end = tl.segments.find((s) => s.back)?.start ?? tl.duration
  for (let at = 0; at <= end; at += 1 / 60) {
    const d = Math.abs(positionAt(tl, at) - y)
    if (d < gap - 0.01) { gap = d; best = at }
  }
  return best
}

export interface EditorHandle { edit: (item: QueueItem) => void }

/** One website: look at it, choose how it scrolls, and put it in the queue. Nothing is recorded here. */
export function Editor({ ref, active, settings, setSettings, set, onQueued }: {
  ref: Ref<EditorHandle>
  /** Whether this screen is in front. It keeps its page while another one is. */
  active: boolean
  settings: Settings
  setSettings: (s: Settings) => void
  set: (p: Partial<Settings>) => void
  onQueued: (q: QueueState, message: string) => void
}) {
  const [url, setUrl] = useState(lastUrl.get)
  const [page, setPage] = useState<PageState | null>(null)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [stops, setStops] = useState<OwnStop[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  /** The video in the queue that is being changed. */
  const [changing, setChanging] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [shotBusy, setShotBusy] = useState(false)

  const video = settings.output === 'video'
  /** Of the pictures: the size, and the place on the page to look at. */
  const [sizeAt, setSizeAt] = useState(0)
  const [placeAt, setPlaceAt] = useState(0)
  const shot = video ? undefined : settings.shotSizes[sizeAt] ?? settings.shotSizes[0]
  const format = shot ? shapeFor(settings, shot.width, shot.height) : shapeOf(settings)
  const look = format.view
  const frame_ = viewOf(look)!
  const view = page?.views[look]
  const host = page ? new URL(page.url).hostname.replace(/^www\./, '') : ''

  /* ------------------------------------------------------ loading the page */

  const open = async (link: string, shape: string, own: OwnStop[] = []) => {
    setOpening(true)
    setProblem(null)
    try {
      const p = await api.open(link, shape)
      lastUrl.set(link)
      player.seek(0)
      setPage(p)
      setStops(own)
      setSelected(null)
      setPlaceAt(0)
      return true
    } catch (err) {
      setPage(null)
      setProblem((err as Error).message)
      return false
    } finally {
      setOpening(false)
    }
  }
  const load = (e: FormEvent) => {
    e.preventDefault()
    setChanging(null)
    void open(url, look)
  }
  useImperativeHandle(ref, () => ({
    edit: (item) => {
      setUrl(item.url)
      setSettings(item.settings)
      setSizeAt(0)
      setChanging(item.state.status === 'waiting' || item.state.status === 'error' ? item.id : null)
      void open(item.url, shapeOf(item.settings).view, item.own.map(own))
    },
  }))

  const pageId = page?.id
  const settled = view?.status === 'error' || (view?.status === 'ready' && !!view.photo)
  useEffect(() => {
    if (!pageId || settled) return
    let live = true
    let timer = 0
    const ask = async () => {
      try {
        const p = await api.page(pageId, look)
        if (live) setPage((old) => (old?.id === p.id ? p : old))
      } catch (err) {
        if (!live) return
        setProblem((err as Error).message)
        setPage(null)
        return
      }
      if (live) timer = window.setTimeout(ask, 500)
    }
    void ask()
    return () => { live = false; clearTimeout(timer) }
  }, [pageId, look, settled])

  // How long loading takes here, so the loading screen can say what to expect.
  const loadBegan = useRef(0)
  useEffect(() => { loadBegan.current = performance.now() }, [pageId, look])

  /* --------------------------------------------------------------- timeline */

  const timeline = useMemo(
    () => {
      if (!view?.height || !view.sections) return null
      // Pictures have no time. The whole page can be looked at.
      if (!video) return { ...buildTimeline({ ...DEFAULTS, maxClip: Infinity }, pageEndFor(view.height, frame_.height), []), segments: [], duration: 0 }
      return timelineFor(settings, { height: view.height, sections: view.sections }, stops.map((s) => s.y))
    },
    [settings, video, view?.height, view?.sections, frame_.height, stops],
  )
  useEffect(() => { player.setDuration(timeline?.duration ?? 0) }, [timeline])
  const places = useMemo(
    () => (video || !view?.height || !view.sections ? null
      : settings.output === 'hero' ? [{ label: t('The top of the page'), y: 0 }] : placesOf(settings, { height: view.height, sections: view.sections }, look)),
    [settings, video, view?.height, view?.sections, look],
  )
  const place = Math.min(placeAt, (places?.length ?? 1) - 1)

  // Start moving as soon as there is something to see.
  const ready = view?.status === 'ready'
  const inFront = useRef(active)
  inFront.current = active
  useEffect(() => {
    if (!ready) return
    if (inFront.current) player.play()
    const took = (performance.now() - loadBegan.current) / 1000
    if (took > 3) loadTime.learn(took)
  }, [ready, pageId, look])
  useEffect(() => { if (!active || !video) player.pause() }, [active, video])

  /* ------------------------------------------------------------------ stops */

  const pageEnd = view?.height ? pageEndFor(view.height, frame_.height) : 0
  const clamp = (y: number) => Math.round(Math.min(pageEnd, Math.max(0, y)))
  const sorted = useMemo(() => [...stops].sort((a, b) => a.y - b.y), [stops])
  const isOwn = settings.pauseMode === 'own'
  const markers: Marker[] = places ? places.map(({ y }, i) => ({ key: i, y, inVideo: true })) : isOwn
    ? sorted.map((s) => ({ key: s.id, y: s.y, inVideo: !!timeline?.stops.includes(s.y) }))
    : (timeline?.stops ?? []).map((y, i) => ({ key: -1 - i, y, inVideo: true }))

  const lookAt = (y: number) => {
    if (places) return setPlaceAt(places.reduce((best, x, i) => (Math.abs(x.y - y) < Math.abs(places[best].y - y) ? i : best), 0))
    setSelected(null)
    if (timeline) player.seek(timeAt(timeline, clamp(y)))
  }
  const selectStop = (id: number, list = stops) => {
    const s = list.find((x) => x.id === id)
    setSelected(id)
    if (s && timeline) player.seek(timeAt(timeline, s.y))
  }
  const addStop = (y: number, list = stops) => {
    const next = own(clamp(y))
    const all = [...list, next]
    setStops(all)
    set({ pauseMode: 'own' })
    selectStop(next.id, all)
  }
  const moveStop = (id: number, y: number) => places ? undefined : setStops((l) => l.map((s) => (s.id === id ? { ...s, y: clamp(y) } : s)))
  /** Taking hold of a suggested stop turns all of them into your own. */
  const grab = (key: number) => {
    if (places) { setPlaceAt(key); return key }
    if (key > 0) { selectStop(key); return key }
    const mine = (timeline?.stops ?? []).slice(0, MAX_OWN_STOPS).map(own)
    const id = mine[Math.min(mine.length - 1, -1 - key)].id
    setStops(mine)
    set({ pauseMode: 'own' })
    selectStop(id, mine)
    return id
  }
  const stopHere = () => {
    if (!timeline) return
    const base = isOwn ? stops : []
    if (base.length >= MAX_OWN_STOPS) return void toast(t('{n} stops is the most a video can have.', { n: MAX_OWN_STOPS }))
    addStop(positionAt(timeline, player.time), base)
  }
  const addInWidestGap = () => {
    const end = timeline?.end ?? 0
    const pts = [0, ...sorted.map((s) => s.y).filter((y) => y < end), end]
    let at = 0
    for (let i = 1; i < pts.length; i++) if (pts[i] - pts[i - 1] > pts[at + 1] - pts[at]) at = i - 1
    addStop((pts[at] + pts[at + 1]) / 2)
  }
  const fromSections = () => {
    if (!view?.sections) return
    const { stops: ys } = sectionStops(view.sections, frame_.height, pageEnd, settings)
    setStops(ys.slice(0, MAX_OWN_STOPS).map(own))
    setSelected(null)
    if (!ys.length) toast(t('No section can be stopped at in this format.'))
  }
  const clearSelection = useCallback(() => setSelected(null), [])
  const playing = usePlaying()
  useEffect(() => { if (playing) setSelected(null) }, [playing])
  const selIndex = isOwn && video ? sorted.findIndex((s) => s.id === selected) : -1
  const selectedStop = selIndex >= 0 ? { n: selIndex + 1, y: sorted[selIndex].y } : null

  // The playhead goes along when a stop is moved.
  const selY = selectedStop?.y
  useEffect(() => { if (selY !== undefined && timeline) player.seek(timeAt(timeline, selY)) }, [selY, timeline])

  /* ----------------------------------------------------------------- output */

  const addToQueue = async () => {
    if (!page) return
    setAdding(true)
    try {
      const q = await api.queue.page({ pageId: page.id, settings, own: stops.map((s) => s.y), instead: changing ?? undefined })
      onQueued(q, changing ? t('Saved in the queue') : t('Added to the queue'))
      setChanging(null)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setAdding(false)
    }
  }

  // The big picture is always the whole page, in the layout that was chosen.
  const shotLook = settings.screen === PAGE_WIDTH ? `16x9${settings.clean ? '-clean' : ''}` : look
  const screenshot = async () => {
    if (!page) return
    setShotBusy(true)
    try {
      const r = await fetch(api.file(page.id, shotLook, 'page.png'))
      if (!r.ok) throw new Error(translate((await r.json().catch(() => ({}))).error ?? t('The screenshot couldn’t be made.')))
      const blob = URL.createObjectURL(await r.blob())
      save(blob, `${host}-full-page.png`)
      setTimeout(() => URL.revokeObjectURL(blob), 60_000)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setShotBusy(false)
    }
  }
  const shotHeight = page?.views[shotLook]?.height
  const sharp = settings.screen <= 500 ? 2 : 1

  return (
    <main className={cn('grid min-h-0 flex-1 grid-cols-[14.5rem_minmax(0,1fr)_19rem] gap-3', !active && 'hidden')}>
      <MakePanel s={settings} set={set} />

      <section aria-label={t('Preview')} className="flex min-h-0 min-w-0 flex-col gap-3 rounded-xl border bg-card p-3">
        <form onSubmit={load} className="flex gap-2">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={url} onChange={(e) => setUrl(e.target.value)} aria-label={t('Website link')} placeholder={t('Paste a website link…')}
              inputMode="url" autoComplete="url" spellCheck={false} className="h-9 pl-8"
            />
          </div>
          <Button type="submit" size="lg" className="px-5" disabled={opening || !url.trim()}>{opening && <Loader2 className="animate-spin" />} {t('Load')}</Button>
        </form>

        <Preview
          pageId={pageId ?? null} host={host} shape={format} frame={settings} view={view} timeline={timeline} selectedStop={selectedStop}
          showing={places ? places[place].y : selectedStop?.y ?? null}
          problem={problem ?? (view?.status === 'error' ? translate(view.error ?? '') || t('This page couldn’t be loaded.') : null)}
          onDragStop={(y) => selected !== null && moveStop(selected, y)}
        >
          {pageId && view?.height && timeline && (
            <PageMap
              pageId={pageId} look={look} view={view} timeline={timeline} markers={markers} fixed={!!places}
              selected={places ? place : selected} showing={places ? places[place].y : selectedStop?.y ?? null}
              onLook={lookAt} onGrab={grab} onMove={moveStop}
            />
          )}
        </Preview>

        {video ? (
          <>
            <div className="flex items-center gap-3">
              <PlayButton disabled={!timeline} />
              <Clock total={timeline?.duration ?? 0} />
              <Button variant="outline" size="sm" className="ml-auto" onClick={stopHere} disabled={!timeline}><MapPinPlus /> {t('Stop on this frame')}</Button>
            </div>
            <TimelineChart timeline={timeline} onScrub={clearSelection} />
          </>
        ) : <ShotsBar sizes={settings.shotSizes} size={shot ? settings.shotSizes.indexOf(shot) : 0} onSize={setSizeAt} places={places} place={place} onPlace={setPlaceAt} />}
      </section>

      <SettingsPanel
        s={settings} set={set} onReset={() => { setSettings(DEFAULTS); setStops([]); setSelected(null) }}
        picture={{ busy: shotBusy, ready: !!timeline, size: shotHeight ? `${settings.screen * sharp} × ${count(shotHeight * sharp)}` : '', save: screenshot }}
        stops={{
          timeline, sectionCount: view?.sections?.length ?? null, list: sorted, selected,
          onSelect: selectStop, onAdd: addInWidestGap, onClear: () => { setStops([]); setSelected(null) }, onFromSections: fromSections,
          onRemove: (id) => { setStops((l) => l.filter((s) => s.id !== id)); if (selected === id) setSelected(null) },
          onNudge: (id, by) => { const s = stops.find((x) => x.id === id); if (s) { setSelected(id); moveStop(id, s.y + by) } },
        }}
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-xs leading-4.5 [&_dd]:text-right [&_dd]:font-medium [&_dd]:tabular-nums [&_dt]:text-muted-foreground">
          {video ? (
            <>
              <dt>{t('Video')}</dt><dd>{format.width}×{format.height}, {settings.fps} fps</dd>
              <dt>{t('Length')}</dt>
              <dd>{timeline ? [secs(timeline.duration), timeline.stops.length && t(timeline.stops.length === 1 ? '{n} pause' : '{n} pauses', { n: timeline.stops.length })].filter(Boolean).join(', ') + (settings.preloader ? ` + ${t('preloader')}` : '') : '–'}</dd>
              <dt>{t('To make')}</dt>
              <dd>{timeline ? `${about(speed.estimate(settings, timeline.duration))}, ≈ ${size((BYTES[settings.format] ?? 250_000 + format.width * format.height * 0.35) * timeline.duration * (settings.fps === 60 ? 1 : 0.7))}` : '–'}</dd>
            </>
          ) : (
            <>
              <dt>{t('Pictures')}</dt><dd>{places ? places.length * settings.shotSizes.length : '–'}</dd>
              <dt>{t('File type')}</dt><dd>{settings.shotFormat.toUpperCase()}{settings.shotSharp && ', 2×'}</dd>
              <dt>{t('To make')}</dt><dd>{settings.shotSizes.length ? about(shotSpeed.estimate(settings)) : '–'}</dd>
            </>
          )}
        </dl>
        <Button size="lg" className="w-full" onClick={addToQueue} disabled={!timeline || adding || (!video && !shot)}>
          {changing ? <><Save /> {t('Save in the queue')}</> : <><ListPlus /> {t('Add to the queue')}</>}
        </Button>
      </SettingsPanel>
    </main>
  )
}

function PlayButton({ disabled }: { disabled: boolean }) {
  const playing = usePlaying()
  return <Button variant="secondary" size="icon" className="rounded-full" disabled={disabled} aria-label={playing ? t('Pause the preview') : t('Play the preview')} onClick={() => player.toggle()}>{playing ? <Pause /> : <Play />}</Button>
}

function Clock({ total }: { total: number }) {
  const time = useTime()
  return <span className="text-sm tabular-nums"><span className="inline-block min-w-7 text-right">{secs(Math.min(time, total))}</span> <span className="text-muted-foreground">/ {secs(total)}</span></span>
}
