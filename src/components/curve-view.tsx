import { useEffect, useMemo, useRef } from 'react'
import { progressOf, reach, type Easing } from '../../shared/easing'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** Seconds of rest between two rounds. */
const REST = 0.5
const N = 60

/** The curve, the speed that belongs to it, and a dot that moves the way the page will. */
export function CurveView({ easing: e, seconds, always, className }: {
  easing: Easing
  seconds: number
  /** Keeps going. Otherwise it plays twice after every change, and while the mouse is on it. */
  always?: boolean
  className?: string
}) {
  const { line, pace, y } = useMemo(() => {
    const [low, high] = reach(e, seconds)
    const room = Math.max(1, high - low)
    const y = (p: number) => 36 - ((p - low) / room) * 32
    const pts = Array.from({ length: N + 1 }, (_, i) => progressOf(e, i / N, seconds))
    const speeds = pts.slice(1).map((p, i) => Math.abs(p - pts[i]) * N)
    const top = Math.max(2, ...speeds)
    return {
      y, line: 'M' + pts.map((p, i) => `${((i / N) * 100).toFixed(1)} ${y(p).toFixed(2)}`).join('L'),
      pace: `M0 38L${speeds.map((v, i) => `${(((i + 0.5) / N) * 100).toFixed(1)} ${(38 - (v / top) * 34).toFixed(2)}`).join('L')}L100 38Z`,
    }
  }, [e, seconds])
  const box = useRef<HTMLDivElement>(null)
  const hover = useRef(false)
  useEffect(() => {
    const el = box.current!
    const [dot, runner, mark] = ['dot', 'runner', 'mark'].map((k) => el.querySelector<HTMLElement>(`[data-k=${k}]`)!)
    const began = performance.now()
    let raf = 0
    const show = (p: number) => {
      const at = `${(y(progressOf(e, p, seconds)) / 40) * 100}%`
      dot.style.top = runner.style.top = at
      dot.style.left = mark.style.left = `${p * 100}%`
    }
    const step = () => {
      const round = seconds + REST
      const since = (performance.now() - began) / 1000
      if (always || hover.current || since < round * 2) show(Math.min(1, (since % round) / seconds))
      else show(1)
      raf = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(raf)
  }, [e, seconds, always, y])
  const graph = 'relative h-full min-w-0 flex-1 rounded-md bg-muted/60'
  return (
    <div
      ref={box} role="img" aria-label={t('The curve, its speed, and a dot that moves like the page will')} className={cn('flex h-14 gap-1.5', className)}
      onPointerEnter={() => { hover.current = true }} onPointerLeave={() => { hover.current = false }}
    >
      <div className={cn(graph, 'max-w-4 flex-none basis-4')}><i data-k="runner" className="absolute left-1/2 size-2.5 -translate-1/2 rounded-full bg-stop" /></div>
      <div className={graph}>
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="size-full overflow-visible" fill="none"><path d={line} className="stroke-foreground/60" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>
        <i data-k="dot" className="absolute size-2 -translate-1/2 rounded-full bg-stop" />
      </div>
      <div className={cn(graph, 'overflow-hidden')} title={t('Speed')}>
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="size-full"><path d={pace} className="fill-stop/25" /></svg>
        <i data-k="mark" className="absolute inset-y-0 w-px bg-stop" />
      </div>
    </div>
  )
}
