import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { coverSvg, type FrameLook } from '../../shared/frame'
import { positionAt, viewOf, type Shape, type Timeline } from '../../shared/timeline'
import type { ViewState } from '../../shared/api'
import { api } from '@/lib/client'
import { t } from '@/lib/i18n'
import { useTime } from '@/lib/player'
import { cn } from '@/lib/utils'
import { LoadingPicture, LoadingStatus } from './loading'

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
  /** What is being made: its size, the view of the page, and where the page is in it. */
  shape: Shape
  frame: FrameLook
  view: ViewState | undefined
  /** Why there is no page. */
  problem: string | null
  timeline: Timeline | null
  /** A place on the page to show instead of the playhead's. */
  showing: number | null
  selectedStop: { n: number; y: number } | null
  onDragStop: (y: number) => void
  /** The page map, next to the page. */
  children: ReactNode
}) {
  const time = useTime()
  const look = p.shape.view
  const { width: vw, height: vh } = viewOf(look)!
  const y = p.timeline ? positionAt(p.timeline, time) : 0
  // A stop below the cut has no moment in the video, but you can still look at it.
  const shown = p.showing ?? y
  const src = p.pageId && p.view?.preview ? api.file(p.pageId, look, 'preview.mp4') : null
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
    const scale = (vw / box.current.clientWidth) * (p.shape.width / p.shape.page.width)
    p.onDragStop(drag.current.y - (e.clientY - drag.current.from) * scale)
  }
  const up = () => { drag.current = null }

  const framed = p.frame.frame !== 'none'
  // Without a frame, the picture is the page's own window.
  const all = framed ? p.shape : { width: vw, height: vh }
  const at = framed ? p.shape.page : { x: 0, y: 0, ...all }
  const ratio = all.width / all.height
  const inside: CSSProperties = { left: `${(at.x / all.width) * 100}%`, top: `${(at.y / all.height) * 100}%`, width: `${(at.width / all.width) * 100}%`, height: `${(at.height / all.height) * 100}%` }
  const { frame, frameSpace, frameRound, frameShadow, background, colour, colour2, backgroundPicture } = p.frame
  const cover = useMemo(
    () => (frame === 'none' ? '' : coverSvg({ frame, frameSpace, frameRound, frameShadow, background, colour, colour2, backgroundPicture }, p.shape.width, p.shape.height, p.host || 'example.com', backgroundPicture && api.backgroundFile(backgroundPicture))),
    [frame, frameSpace, frameRound, frameShadow, background, colour, colour2, backgroundPicture, p.shape.width, p.shape.height, p.host],
  )
  const tall = ratio < 1.2
  const loading = p.pageId && !p.problem && p.view?.status !== 'error' && p.view?.status !== 'ready'
  // Both the page and its map grow with the window, and always fit in it.
  const size: CSSProperties = { width: `min(100cqw - 7.75rem, (100cqh - 1.625rem) * ${ratio})` }
  return (
    <div className="[container-type:size] flex min-h-0 flex-1 items-center justify-center gap-3">
      <div className="flex shrink-0 flex-col overflow-hidden rounded-lg border bg-muted" style={size}>
        <div className="flex h-6 shrink-0 items-center gap-1 border-b bg-card px-2.5 text-xs text-muted-foreground">
          <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/40" /><span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/40" /><span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/40" />
          <span className="ml-1.5 truncate">{p.host || t('No page loaded')}</span>
        </div>
        <div
          ref={box} data-testid="stage" className={cn('relative w-full overflow-hidden', stop && 'cursor-grab touch-none active:cursor-grabbing')}
          style={{ aspectRatio: `${all.width} / ${all.height}` }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        >
          <div className="absolute overflow-hidden bg-muted" style={inside}>
            {p.pageId && p.view?.height && !painted && (
              <img
                src={api.file(p.pageId, look, 'map.jpg', p.view.photo ? 'final' : '')} alt={t('Picture of {site}', { site: p.host })} draggable={false}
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
            {loading && !p.view?.height && <LoadingPicture pageId={p.pageId!} look={look} view={p.view} />}
          </div>
          {cover && !p.problem && <div data-testid="cover" className="pointer-events-none absolute inset-0" dangerouslySetInnerHTML={{ __html: cover }} />}
          {stop && painted && (
            <span className="absolute top-2 right-2 rounded-md bg-stop px-2 py-1 text-xs font-medium text-stop-foreground shadow">{tall ? t('Stop {n}', { n: stop.n }) : t('Stop {n} · drag the page to adjust', { n: stop.n })}</span>
          )}
          {p.problem ? (
            <div role="alert" className="absolute inset-0 grid content-center justify-items-center gap-2 bg-card px-6 text-center text-sm text-balance">
              <CircleAlert className="size-6 text-destructive" aria-hidden />
              <p className="font-medium">{t('This page couldn’t be loaded')}</p>
              <p className="text-muted-foreground">{p.problem}</p>
            </div>
          ) : !p.pageId && (
            <p className="absolute grid place-items-center px-6 text-center text-sm text-balance text-muted-foreground" style={inside}>{t('Paste a link above and press Load to see the page here.')}</p>
          )}
          {loading && !tall && <div className="absolute inset-x-0 bottom-0 border-t bg-background px-4 py-2.5"><LoadingStatus key={p.pageId + look} view={p.view} /></div>}
        </div>
      </div>
      {!(loading && tall) && <div className={cn('w-28 shrink-0', !p.children && 'rounded-lg bg-muted/50')} style={{ height: `min(100cqh, (100cqw - 7.75rem) / ${ratio} + 1.625rem)` }}>{p.children}</div>}
      {loading && tall && <div className="w-60 shrink-0"><LoadingStatus key={p.pageId + look} view={p.view} column /></div>}
    </div>
  )
}
