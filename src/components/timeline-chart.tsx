import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { positionAt, type Timeline } from '../../shared/timeline'
import { player, useTime } from '@/lib/player'
import { t } from '@/lib/i18n'
import { px, secs } from '@/lib/utils-format'

const H = 64
const PAD = 7

/** Keeps its place while there is no page yet, so nothing jumps around later. */
export const TimelineChart = ({ timeline, onScrub }: { timeline: Timeline | null; onScrub: () => void }) =>
  timeline ? <Chart timeline={timeline} onScrub={onScrub} /> : <div className="mt-5.5 h-20 rounded-md bg-muted/50" />

function Chart({ timeline: tl, onScrub }: { timeline: Timeline; onScrub: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const time = useTime()
  const top = (y: number) => PAD + (tl.end ? y / tl.end : 0) * (H - PAD * 2)
  const path = useMemo(() => {
    // Segment edges are always included, so pauses have sharp corners.
    const times = new Set<number>()
    for (const s of tl.segments) for (let i = 0; i <= (s.kind === 'move' ? 32 : 1); i++) times.add(s.start + ((s.end - s.start) * i) / (s.kind === 'move' ? 32 : 1))
    return 'M' + [...times].sort((a, b) => a - b).map((at) => `${((at / tl.duration) * 1000).toFixed(2)} ${top(positionAt(tl, at)).toFixed(2)}`).join('L')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tl])
  const step = tl.duration <= 12 ? 1 : tl.duration <= 26 ? 2 : 5
  const ticks = Array.from({ length: Math.floor((tl.duration - step * 0.4) / step) + 1 }, (_, i) => i * step)

  const scrub = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    onScrub()
    player.seek(((e.clientX - r.left) / r.width) * tl.duration)
  }
  const key = (e: KeyboardEvent) => {
    const d = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: 1, ArrowDown: -1 }[e.key]
    if (!d && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    onScrub()
    if (e.key === 'Home') player.seek(0)
    else if (e.key === 'End') player.seek(tl.duration)
    else player.seek(time + d! * (e.shiftKey ? 1 : 0.1))
  }
  const left = `${(time / tl.duration) * 100}%`
  return (
    <div>
      <div
        ref={box} className="relative mt-5.5 cursor-ew-resize touch-none select-none"
        onPointerDown={(e) => { if (!e.button) { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) } }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e) }}
      >
        <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" className="block h-16 w-full" role="img" aria-label={t('Scroll position over time: down the page as the video plays')}>
          <line x1="0" x2="1000" y1={H} y2={H} className="stroke-border" vectorEffect="non-scaling-stroke" />
          {tl.segments.filter((s) => s.stop >= 0 && s.kind === 'hold').map((s) => (
            <rect key={s.start} x={(s.start / tl.duration) * 1000} width={((s.end - s.start) / tl.duration) * 1000} y={top(s.from) - 6} height={12} className="fill-stop/30" />
          ))}
          <path d={path} data-testid="curve" fill="none" className="stroke-stop" strokeWidth="2.25" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="pointer-events-none absolute bottom-1 left-0 text-[11px] text-muted-foreground tabular-nums">{t('{px} down the page', { px: px(tl.end) })}</span>
        <div
          role="slider" tabIndex={0} aria-label={t('Playhead: drag to move through the video. Arrow keys step 0.1 s, Shift for 1 s.')}
          aria-valuemin={0} aria-valuemax={+tl.duration.toFixed(1)} aria-valuenow={+time.toFixed(1)} aria-valuetext={`${secs(time)} / ${secs(tl.duration)}`}
          onKeyDown={key} className="absolute -top-5 bottom-0 w-px bg-foreground outline-none [&:focus-visible>span]:ring-3 [&:focus-visible>span]:ring-ring/60" style={{ left }}
        >
          <span className="absolute top-0 left-1/2 rounded bg-foreground px-1.5 py-0.5 text-[11px] leading-none font-medium whitespace-nowrap text-background tabular-nums" style={{ transform: `translateX(-${(time / tl.duration) * 100}%)` }}>{secs(time)}</span>
        </div>
      </div>
      <div className="relative mt-1 h-3 text-[11px] leading-3 text-muted-foreground tabular-nums">
        {ticks.map((at) => <span key={at} className={at ? 'absolute -translate-x-1/2' : 'absolute'} style={{ left: `${(at / tl.duration) * 100}%` }}>{at}</span>)}
      </div>
    </div>
  )
}
