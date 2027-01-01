import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { positionAt, viewOf, type Timeline, type ViewKey } from '../../shared/timeline'
import type { ViewState } from '../../shared/api'
import { api } from '@/lib/client'
import { t } from '@/lib/i18n'
import { useTime } from '@/lib/player'
import { cn } from '@/lib/utils'

export interface Marker { key: number; y: number; inVideo: boolean }

export function PageMap(p: {
  pageId: string
  look: ViewKey
  view: ViewState
  timeline: Timeline
  markers: Marker[]
  selected: number | null
  /** The spot the preview is showing, when that isn't the playhead's. */
  showing: number | null
  /** Look at a spot on the page. */
  onLook: (y: number) => void
  /** Returns the key to keep dragging: dragging a suggested stop makes it your own. */
  onGrab: (key: number) => number
  onMove: (key: number, y: number) => void
  /** The markers can be chosen, but not moved. */
  fixed?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ key: number; offset: number } | 'look' | null>(null)
  const time = useTime()
  const height = p.view.height!
  const vh = viewOf(p.look)!.height
  const y = p.showing ?? positionAt(p.timeline, time)
  const pct = (v: number) => `${(v / height) * 100}%`
  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return ((e.clientY - r.top) / r.height) * height
  }
  const down = (e: PointerEvent) => {
    if (e.button) return
    box.current!.setPointerCapture(e.pointerId)
    const pin = (e.target as HTMLElement).closest<HTMLElement>('[data-pin]')
    if (pin) {
      const m = p.markers.find((x) => x.key === +pin.dataset.pin!)!
      drag.current = { key: p.onGrab(m.key), offset: at(e) - m.y }
    } else {
      drag.current = 'look'
      p.onLook(at(e) - vh / 2)
    }
  }
  const move = (e: PointerEvent) => {
    if (drag.current === 'look') p.onLook(at(e) - vh / 2)
    else if (drag.current) p.onMove(drag.current.key, at(e) - drag.current.offset)
  }
  const up = () => { drag.current = null }
  const key = (e: KeyboardEvent) => {
    const d = { ArrowDown: 0.05, ArrowUp: -0.05, PageDown: 0.25, PageUp: -0.25 }[e.key]
    if (e.key === 'Home') p.onLook(0)
    else if (e.key === 'End') p.onLook(p.timeline.end)
    else if (d) p.onLook(y + d * p.timeline.end)
    else return
    e.preventDefault()
  }
  const cut = p.timeline.end + vh
  return (
    <div
      ref={box} role="slider" tabIndex={0} aria-label={t('Page map: the whole page, with the part in view framed. Click to jump there.')}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((y / Math.max(1, p.timeline.pageEnd)) * 100)}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
      className="relative h-full touch-none overflow-hidden rounded-lg border bg-muted outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <img src={api.file(p.pageId, p.look, 'map.jpg', p.view.photo ? 'final' : '')} alt="" draggable={false} className="size-full" />
      <div className="absolute inset-0 bg-background/45" />
      {p.view.sections?.map((s) => <i key={s.top} className="absolute left-0 h-px w-2.5 bg-foreground" style={{ top: pct(s.top) }} title={s.label} />)}
      <div className="absolute inset-x-0 rounded-sm border-2 border-stop bg-stop/20" style={{ top: 0, height: pct(vh), transform: `translateY(${(y / vh) * 100}%)` }} />
      {cut < height - 1 && (
        <div className="absolute inset-x-0 bottom-0 grid place-items-center bg-background/80 text-center text-xs text-muted-foreground" style={{ top: pct(cut) }}>
          {(height - cut) / height > 0.08 && t('Not in video')}
        </div>
      )}
      {p.markers.map((m, i) => (
        <div
          key={m.key} data-pin={m.key} title={p.fixed ? t('Picture {n}', { n: i + 1 }) : t('Stop {n}: drag to move', { n: i + 1 })} className={cn('group absolute inset-x-0 -mt-2 h-4', p.fixed ? 'cursor-pointer' : 'cursor-ns-resize')} style={{ top: `max(0.5rem, ${pct(m.y)})` }}
        >
          <i className={cn('absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-stop group-hover:h-1', !m.inVideo && 'opacity-40')} />
          <span className={cn('absolute top-0 left-0 grid h-4 min-w-4 place-items-center rounded-r-sm bg-stop px-1 text-[10px] leading-none font-semibold text-stop-foreground', !m.inVideo && 'opacity-50', p.selected === m.key && 'ring-2 ring-foreground')}>{i + 1}</span>
        </div>
      ))}
    </div>
  )
}
