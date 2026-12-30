import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { CircleAlert, Link2, Loader2, MapPinPlus, Pause, Play } from 'lucide-react'
import { toast } from 'sonner'
import type { PageState } from '../shared/api'
import {
  DEFAULTS, MAX_OWN_STOPS, PAGE_WIDTH, pageEndFor, planFrames, positionAt, sectionStops, shapeOf, timelineFor, viewOf,
  type Settings, type Timeline,
} from '../shared/timeline'
import { AiButton } from '@/components/ai-dialog'
import { BulkScreen, useBulk } from '@/components/bulk-screen'
import { MotionPanel } from '@/components/motion-panel'
import { OutputPanel } from '@/components/output-panel'
import { PageMap, type Marker } from '@/components/page-map'
import { Preview, stageWidth } from '@/components/preview'
import { RenderBar } from '@/components/render-bar'
import { TimelineChart } from '@/components/timeline-chart'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Toaster } from '@/components/ui/sonner'
import { api, save, type Render } from '@/lib/client'
import { desktop, type Saved } from '@/lib/desktop'
import { player, usePlaying, useTime } from '@/lib/player'
import { lastUrl, loadTime, speed, useSettings } from '@/lib/storage'
import { about, px, secs, size } from '@/lib/utils-format'

export interface OwnStop { id: number; y: number }
let nextId = 1
const own = (y: number): OwnStop => ({ id: nextId++, y })

/** Typical bytes per second of video, from real renders. */
const BYTES: Record<string, number> = { '1080p': 1_200_000, '4k': 1_600_000, '9x16': 700_000, '1x1': 600_000 }

/** The moment in the video closest to a scroll position. */
function timeAt(tl: Timeline, y: number) {
  let best = 0
  let gap = Infinity
  for (let t = 0; t <= tl.duration; t += 1 / 60) {
    const d = Math.abs(positionAt(tl, t) - y)
    if (d < gap - 0.01) { gap = d; best = t }
  }
  return best
}

export default function App() {
  const [settings, setSettings] = useSettings()
  const set = useCallback((p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p })), [setSettings])
  const [url, setUrl] = useState(lastUrl.get)
  const [page, setPage] = useState<PageState | null>(null)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [stops, setStops] = useState<OwnStop[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [job, setJob] = useState<Render | null>(null)
  const [mode, setMode] = useState<'one' | 'many'>('one')
  const [shotBusy, setShotBusy] = useState(false)

  const format = shapeOf(settings)
  const look = format.view
  const frame_ = viewOf(look)!
  const pixels = format.width * format.height
  /** Sizes that take equally long to make share one name. */
  const kind = settings.format === 'custom' ? `${format.width}x${format.height}` : settings.format
  const view = page?.views[look]
  const host = page ? new URL(page.url).hostname.replace(/^www\./, '') : ''

  /* ------------------------------------------------------ loading the page */

  const load = async (e?: FormEvent) => {
    e?.preventDefault()
    setOpening(true)
    setProblem(null)
    try {
      const p = await api.open(url, look)
      lastUrl.set(url)
      player.seek(0)
      setPage(p)
      setStops([])
      setSelected(null)
      setJob((j) => (j?.status === 'done' ? null : j))
    } catch (err) {
      setProblem((err as Error).message)
    } finally {
      setOpening(false)
    }
  }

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
    () => (view?.height && view.sections ? timelineFor(settings, { height: view.height, sections: view.sections }, stops.map((s) => s.y)) : null),
    [settings, view?.height, view?.sections, stops],
  )
  useEffect(() => { player.setDuration(timeline?.duration ?? 0) }, [timeline])

  // Start moving as soon as there is something to see.
  const ready = view?.status === 'ready'
  useEffect(() => {
    if (!ready) return
    player.play()
    const took = (performance.now() - loadBegan.current) / 1000
    if (took > 3) loadTime.learn(took)
  }, [ready, pageId, look])
  useEffect(() => { if (view?.status === 'error') setProblem(view.error ?? 'This page couldn’t be loaded.') }, [view?.status, view?.error])

  /* ------------------------------------------------------------------ stops */

  const pageEnd = view?.height ? pageEndFor(view.height, frame_.height) : 0
  const clamp = (y: number) => Math.round(Math.min(pageEnd, Math.max(0, y)))
  const sorted = useMemo(() => [...stops].sort((a, b) => a.y - b.y), [stops])
  const isOwn = settings.pauseMode === 'own'
  const markers: Marker[] = isOwn
    ? sorted.map((s) => ({ key: s.id, y: s.y, inVideo: !!timeline?.stops.includes(s.y) }))
    : (timeline?.stops ?? []).map((y, i) => ({ key: -1 - i, y, inVideo: true }))

  const lookAt = (y: number) => {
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
  const moveStop = (id: number, y: number) => setStops((l) => l.map((s) => (s.id === id ? { ...s, y: clamp(y) } : s)))
  /** Taking hold of a suggested stop turns all of them into your own. */
  const grab = (key: number) => {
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
    if (base.length >= MAX_OWN_STOPS) return void toast(`${MAX_OWN_STOPS} stops is the most a video can have.`)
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
    if (!ys.length) toast('No section can be stopped at in this format.')
  }
  const clearSelection = useCallback(() => setSelected(null), [])
  const playing = usePlaying()
  useEffect(() => { if (playing) setSelected(null) }, [playing])
  const selIndex = isOwn ? sorted.findIndex((s) => s.id === selected) : -1
  const selectedStop = selIndex >= 0 ? { n: selIndex + 1, y: sorted[selIndex].y } : null

  // The playhead goes along when a stop is moved.
  const selY = selectedStop?.y
  useEffect(() => { if (selY !== undefined && timeline) player.seek(timeAt(timeline, selY)) }, [selY, timeline])

  /* ----------------------------------------------------------------- output */

  const frames = useMemo(() => (timeline ? planFrames(timeline, settings.fps).length : 0), [timeline, settings.fps])
  const began = useRef({ at: 0, frames: 0, format: '', look: '' })
  const render = async () => {
    if (!page) return
    try {
      setSaved(null)
      player.pause()
      began.current = { at: 0, frames, format: kind, look }
      setJob(await api.render(page.id, settings, stops.map((s) => s.y)))
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  const jobId = job?.id
  const running = !!job && !['done', 'error', 'cancelled'].includes(job.status)
  useEffect(() => {
    if (!jobId || !running) return
    let live = true
    let timer = 0
    const ask = async () => {
      try {
        const r = await api.renderState(jobId)
        if (!live) return
        if (r.status !== 'waiting' && !began.current.at) began.current.at = performance.now()
        if (r.status === 'done') {
          const b = began.current
          speed.learn(b.format, b.frames, (performance.now() - b.at) / 1000)
          save(api.video(jobId))
        }
        if (r.status === 'error') toast.error(r.error ?? 'The video couldn’t be made.')
        setJob(r.status === 'error' || r.status === 'cancelled' ? null : r)
      } catch (err) {
        if (!live) return
        toast.error((err as Error).message)
        setJob(null)
        return
      }
      if (live) timer = window.setTimeout(ask, 500)
    }
    void ask()
    return () => { live = false; clearTimeout(timer) }
  }, [jobId, running])

  // The desktop app shows progress on the taskbar, and says where files went.
  const bulk = useBulk()
  const progress = running ? (job?.progress ?? 0) : bulk.progress
  useEffect(() => desktop?.busy(progress), [progress])
  const [saved, setSaved] = useState<Saved | null>(null)
  useEffect(() => desktop?.onSaved((s) => {
    if (s.error) return void toast.error(s.error)
    if (s.name.endsWith('.mp4')) setSaved(s)
    else toast.success('Screenshot saved', { description: s.folder, action: { label: 'Show', onClick: () => desktop?.show(s.name) } })
  }), [])

  // The big picture is always the whole page, in the layout that was chosen.
  const shotLook = settings.screen === PAGE_WIDTH ? `16x9${settings.clean ? '-clean' : ''}` : look
  const screenshot = async () => {
    if (!page) return
    setShotBusy(true)
    try {
      const r = await fetch(api.file(page.id, shotLook, 'page.png'))
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'The screenshot couldn’t be made.')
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
    <div className="mx-auto max-w-[1360px] px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Website scroll video</h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">Turn a web page into a smooth scrolling MP4, recorded frame by frame on this computer.</p>
        </div>
        <AiButton />
      </header>
      <Tabs value={mode} onValueChange={(v) => { player.pause(); setMode(v as typeof mode) }} className="mt-5">
        <TabsList>
          <TabsTrigger value="one">One website</TabsTrigger>
          <TabsTrigger value="many">Many websites{bulk.state?.running && mode === 'one' ? ` · ${bulk.done} of ${bulk.state.items.length}` : ''}</TabsTrigger>
        </TabsList>
      </Tabs>
      {mode === 'many' ? <BulkScreen bulk={bulk} settings={settings} set={set} /> : <>

      <form onSubmit={load} className="mt-3 flex gap-2">
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Website link" placeholder="Paste a website link…"
            inputMode="url" autoComplete="url" spellCheck={false} className="h-11 pl-9 text-base md:text-base"
          />
        </div>
        <Button type="submit" className="h-11 px-6" disabled={opening || !url.trim()}>{opening && <Loader2 className="animate-spin" />} Load</Button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">Any public page. Sites behind a login or a bot check can’t be recorded.</p>

      {problem && (
        <Alert variant="destructive" className="mt-4">
          <CircleAlert />
          <AlertTitle>This page couldn’t be loaded</AlertTitle>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}

      <main className="mt-6 grid items-start gap-4 lg:grid-cols-[250px_minmax(0,1fr)_270px]">
        <section aria-label="Motion" className="order-2 rounded-xl border bg-card p-4 lg:order-1"><MotionPanel s={settings} set={set} /></section>

        <section aria-label="Preview" className="order-1 min-w-0 rounded-xl border bg-card p-4 lg:order-2">
          <div className="flex justify-center gap-3">
            <div className="min-w-0" style={{ width: stageWidth(look) }}>
              <Preview
                pageId={pageId ?? null} host={host} look={look} view={view} timeline={timeline} selectedStop={selectedStop}
                recording={jobId && running && job.live && began.current.look === look ? api.live(jobId, job.live) : null}
                onDragStop={(y) => selected !== null && moveStop(selected, y)}
              />
            </div>
            {pageId && view?.height && timeline && (
              // The map follows the preview's height; long pages get a minimum width so markers stay usable.
              <div className="relative shrink-0" style={{ width: `clamp(72px, ${((frame_.width / view.height) * (frame_.width / frame_.height > 1.3 ? 380 : frame_.width / frame_.height > 0.8 ? 480 : 590)).toFixed(0)}px, 190px)` }}>
                <div className="absolute inset-0">
                  <PageMap
                    pageId={pageId} look={look} view={view} timeline={timeline} markers={markers} selected={selected} showing={selectedStop?.y ?? null}
                    onLook={lookAt} onGrab={grab} onMove={moveStop}
                  />
                </div>
              </div>
            )}
          </div>

          {timeline ? (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <PlayButton />
                <Clock total={timeline.duration} />
                <Button variant="outline" onClick={stopHere}><MapPinPlus /> Stop on this frame</Button>
              </div>
              <div className="mt-5"><TimelineChart timeline={timeline} onScrub={clearSelection} /></div>
              <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm [&_dd]:font-medium [&_dd]:tabular-nums [&_div]:flex [&_div]:gap-1.5 [&_dt]:text-muted-foreground">
                <div><dt>Video</dt><dd>{secs(timeline.duration)}</dd></div>
                <div><dt>Size</dt><dd>≈ {size((BYTES[settings.format] ?? 250_000 + pixels * 0.35) * timeline.duration * (settings.fps === 60 ? 1 : 0.7))}</dd></div>
                <div><dt>Format</dt><dd>{format.width}×{format.height}, {settings.fps} fps</dd></div>
                <div><dt>Ready in</dt><dd>{about(speed.estimate(kind, frames, pixels))}</dd></div>
                {settings.pauseMode !== 'none' && <div><dt>Pauses</dt><dd>{timeline.stops.length}</dd></div>}
              </dl>
            </>
          ) : null}
          <Separator className="my-4" />
          <RenderBar
            job={job} saved={saved} fps={settings.fps} ready={!!timeline} shot={{ busy: shotBusy, label: shotHeight ? `Screenshot: ${settings.screen * sharp} × ${px(shotHeight * sharp)}` : '' }}
            onRender={render} onCancel={() => jobId && void api.cancel(jobId).catch(() => {})} onBack={() => setJob(null)} onShot={screenshot}
          />
        </section>

        <section aria-label="Pauses and format" className="order-3 rounded-xl border bg-card p-4">
          <OutputPanel
            s={settings} set={set} timeline={timeline} sectionCount={view?.sections?.length ?? null} own={sorted} selected={selected}
            onSelect={selectStop} onAdd={addInWidestGap} onClear={() => { setStops([]); setSelected(null) }}
            onRemove={(id) => { setStops((l) => l.filter((s) => s.id !== id)); if (selected === id) setSelected(null) }}
            onFromSections={fromSections}
            onNudge={(id, by) => { const s = stops.find((x) => x.id === id); if (s) { setSelected(id); moveStop(id, s.y + by) } }}
            onReset={() => { setSettings(DEFAULTS); setStops([]); setSelected(null) }}
          />
        </section>
      </main>
      </>}
      <Toaster position="bottom-center" />
    </div>
  )
}

function PlayButton() {
  const playing = usePlaying()
  return <Button variant="secondary" size="icon-lg" className="rounded-full" aria-label={playing ? 'Pause the preview' : 'Play the preview'} onClick={() => player.toggle()}>{playing ? <Pause /> : <Play />}</Button>
}

function Clock({ total }: { total: number }) {
  const time = useTime()
  return <span className="text-sm tabular-nums"><span className="inline-block min-w-7 text-right">{time.toFixed(1)}</span> <span className="text-muted-foreground">/ {secs(total)}</span></span>
}
