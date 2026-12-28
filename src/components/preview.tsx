import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { FORMATS, PAGE_WIDTH, VIEW_HEIGHT, positionAt, type Aspect, type Settings, type Timeline } from '../../shared/timeline'
import type { ViewState } from '../../shared/api'
import { api } from '@/lib/client'
import { useTime } from '@/lib/player'
import { cn } from '@/lib/utils'
import { Progress } from '@/components/ui/progress'

/** Shows the page as it looks at one scroll position, out of the recorded preview. */
function useScrub(src: string | null, meta: ViewState['preview'], y: number) {
  const video = useRef<HTMLVideoElement>(null)
  const [blob, setBlob] = useState<string | null>(null)
  const [painted, setPainted] = useState(false)
  useEffect(() => {
    setBlob(null)
    setPainted(false)
    if (!src) return
    let url = ''
    const stop = new AbortController()
    fetch(src, { signal: stop.signal })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => setBlob((url = URL.createObjectURL(b))))
      .catch(() => {})
    return () => {
      stop.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [src])

  const want = meta ? (Math.min(meta.frames - 1, Math.round(y / meta.step)) + 0.5) / meta.fps : 0
  const target = useRef(want)
  target.current = want
  const move = () => {
    const v = video.current
    if (!v || v.readyState < 1 || v.seeking) return
    if (Math.abs(v.currentTime - target.current) > 0.004) v.currentTime = target.current
  }
  useEffect(move, [want, blob])
  return { video, blob, painted, onSeeked: () => { setPainted(true); move() }, onLoaded: move }
}

export function Preview(p: {
  pageId: string | null
  host: string
  aspect: Aspect
  view: ViewState | undefined
  timeline: Timeline | null
  selectedStop: { n: number; y: number } | null
  onDragStop: (y: number) => void
}) {
  const time = useTime()
  const vh = VIEW_HEIGHT[p.aspect]
  const y = p.timeline ? positionAt(p.timeline, time) : 0
  // A stop below the cut has no moment in the video, but you can still look at it.
  const shown = p.selectedStop ? p.selectedStop.y : y
  const src = p.pageId && p.view?.preview ? api.file(p.pageId, p.aspect, 'preview.mp4') : null
  const { video, blob, painted, onSeeked, onLoaded } = useScrub(src, p.view?.preview, shown)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ from: number; y: number } | null>(null)
  const stop = p.selectedStop

  const down = (e: PointerEvent) => {
    if (!stop || e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { from: e.clientY, y: stop.y }
  }
  const move = (e: PointerEvent) => {
    if (!drag.current || !box.current) return
    const scale = PAGE_WIDTH / box.current.clientWidth
    p.onDragStop(drag.current.y - (e.clientY - drag.current.from) * scale)
  }
  const up = () => { drag.current = null }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border bg-muted">
      <div className="flex h-7 shrink-0 items-center gap-1.5 border-b bg-card px-3 text-xs text-muted-foreground">
        <span className="size-2 rounded-full bg-muted-foreground/40" /><span className="size-2 rounded-full bg-muted-foreground/40" /><span className="size-2 rounded-full bg-muted-foreground/40" />
        <span className="ml-1.5 truncate">{p.host || 'No page loaded'}</span>
      </div>
      <div
        ref={box} data-testid="stage" className={cn('relative w-full overflow-hidden', stop && 'cursor-grab touch-none active:cursor-grabbing')}
        style={{ aspectRatio: `${PAGE_WIDTH} / ${vh}` }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      >
        {p.pageId && p.view?.height && !painted && (
          <img
            src={api.file(p.pageId, p.aspect, 'map.jpg', p.view.photo ? 'final' : '')} alt={`Picture of ${p.host}`} draggable={false}
            className="absolute top-0 left-0 w-full max-w-none select-none"
            style={{ transform: `translateY(${(-shown / p.view.height) * 100}%)` }}
          />
        )}
        {blob && (
          <video
            ref={video} src={blob} muted playsInline preload="auto" onSeeked={onSeeked} onLoadedData={onLoaded}
            className={cn('pointer-events-none absolute inset-0 size-full object-cover', !painted && 'opacity-0')}
          />
        )}
        {stop && painted && (
          <span className="absolute top-2 right-2 rounded-md bg-stop px-2 py-1 text-xs font-medium text-stop-foreground shadow">Stop {stop.n} · drag the page to adjust</span>
        )}
        <Waiting view={p.view} loading={!!p.pageId} />
      </div>
    </div>
  )
}

function Waiting({ view, loading }: { view: ViewState | undefined; loading: boolean }) {
  if (view?.status === 'error' || view?.status === 'ready') return null
  if (!loading) {
    return <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-balance text-muted-foreground">Paste a link above and press Load to see the page here.</p>
  }
  const recording = view?.status === 'recording'
  return (
    <div className={cn('absolute inset-x-0 bottom-0 space-y-2 bg-background/85 px-4 py-3 text-sm backdrop-blur', !recording && 'top-0 grid content-center justify-items-center')}>
      <p>{recording ? 'Recording the live preview. You can already change the settings.' : 'Opening the site and finding its sections…'}</p>
      <Progress value={(view?.progress ?? 0) * 100} className={recording ? '' : 'max-w-60'} aria-label="Loading the page" />
    </div>
  )
}

/** The size the preview takes inside the column: tall formats are capped by height. */
export const stageWidth = (aspect: Aspect) => ({ '16x9': '100%', '1x1': 'min(100%, 460px)', '9x16': 'min(100%, 320px)' })[aspect]
export const aspectOf = (s: Settings) => FORMATS[s.format].aspect
