import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { positionAt, viewOf, type Timeline, type ViewKey } from '../../shared/timeline'
import type { ViewState } from '../../shared/api'
import { api } from '@/lib/client'
import { useTime } from '@/lib/player'
import { cn } from '@/lib/utils'
import { LoadingPage, LivePicture } from './loading'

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
  look: ViewKey
  view: ViewState | undefined
  /** The frame that is being recorded right now. */
  recording: string | null
  timeline: Timeline | null
  selectedStop: { n: number; y: number } | null
  onDragStop: (y: number) => void
}) {
  const time = useTime()
  const { width: vw, height: vh } = viewOf(p.look)!
  const y = p.timeline ? positionAt(p.timeline, time) : 0
  // A stop below the cut has no moment in the video, but you can still look at it.
  const shown = p.selectedStop ? p.selectedStop.y : y
  const src = p.pageId && p.view?.preview ? api.file(p.pageId, p.look, 'preview.mp4') : null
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
    const scale = vw / box.current.clientWidth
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
        style={{ aspectRatio: `${vw} / ${vh}` }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      >
        {p.pageId && p.view?.height && !painted && (
          <img
            src={api.file(p.pageId, p.look, 'map.jpg', p.view.photo ? 'final' : '')} alt={`Picture of ${p.host}`} draggable={false}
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
        {p.recording && (
          <>
            <LivePicture src={p.recording} />
            <span className="absolute top-2 left-2 flex items-center gap-1.5 rounded-md bg-background/90 px-2 py-1 text-xs font-medium shadow">
              <i className="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none" /> Recording this frame
            </span>
          </>
        )}
        {!p.pageId ? (
          <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-balance text-muted-foreground">Paste a link above and press Load to see the page here.</p>
        ) : p.view?.status !== 'error' && p.view?.status !== 'ready' && (
          <LoadingPage key={p.pageId + p.look} pageId={p.pageId} look={p.look} view={p.view} narrow={vw / vh < 0.8} flat={vw / vh > 1.3} />
        )}
      </div>
    </div>
  )
}

/** The size the preview takes inside the column: tall formats are capped by height. */
export const stageWidth = (look: ViewKey) => {
  const { width, height } = viewOf(look)!
  const ratio = width / height
  return ratio > 1.3 ? '100%' : `min(100%, ${Math.round(ratio < 0.8 ? ratio * 569 : 460)}px)`
}
