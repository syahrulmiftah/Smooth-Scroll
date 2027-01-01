import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Check, Copy, Save, Spline, X } from 'lucide-react'
import { cleanCurve, CURVES, HANDLE, readCurve, writeCurve, type Bezier, type Easing } from '../../shared/easing'
import { CurveView } from './curve-view'
import { Heading, Help } from './field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { t, type Msg } from '@/lib/i18n'
import { useOwnCurves } from '@/lib/storage'
import { cn } from '@/lib/utils'

/** Room around the curve for handles that go past the start and the goal. */
const TOP = HANDLE.y.max + 0.08
const TALL = HANDLE.y.max - HANDLE.y.min + 0.16
/** The most curves that fit in the window. */
const MOST = 9
const same = (a: Bezier, b: Bezier) => a.every((v, i) => Math.abs(v - b[i]) < 0.0005)
const path = ([x1, y1, x2, y2]: Bezier) => `M0 ${TOP}C${x1} ${TOP - y1} ${x2} ${TOP - y2} 1 ${TOP - 1}`

/** The curve with its two handles, to be dragged or moved with the arrow keys. */
function Graph({ curve, onChange }: { curve: Bezier; onChange: (c: Bezier) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const held = useRef(0)
  const put = (which: number, x: number, y: number) => onChange(cleanCurve(curve.map((v, i) => (i === which * 2 ? x : i === which * 2 + 1 ? y : v)))!)
  const move = (e: PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const r = box.current!.getBoundingClientRect()
    const round = (v: number) => Math.round(v * 100) / 100
    put(held.current, round((e.clientX - r.left) / r.width), round(TOP - ((e.clientY - r.top) / r.height) * TALL))
  }
  const key = (e: KeyboardEvent, which: number) => {
    const by = e.shiftKey ? 0.1 : 0.01
    const d = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key]
    if (!d) return
    e.preventDefault()
    put(which, curve[which * 2] + d[0], curve[which * 2 + 1] + d[1])
  }
  const [x1, y1, x2, y2] = curve
  const line = { vectorEffect: 'non-scaling-stroke' as const, fill: 'none' }
  return (
    <div className="h-72 rounded-lg border bg-muted/40 px-3">
      <div ref={box} className="relative size-full">
        <svg viewBox={`0 0 1 ${TALL}`} preserveAspectRatio="none" className="size-full overflow-visible" aria-hidden>
          <rect x="0" y={TOP - 1} width="1" height="1" className="fill-card stroke-border" vectorEffect="non-scaling-stroke" />
          <path d={`M0 ${TOP}L${x1} ${TOP - y1}M1 ${TOP - 1}L${x2} ${TOP - y2}`} className="stroke-stop/50" strokeWidth="1.5" {...line} />
          <path d={path(curve)} data-testid="bezier" className="stroke-stop" strokeWidth="3" strokeLinecap="round" {...line} />
        </svg>
        {[0, 1].map((k) => (
          <button
            key={k} type="button" aria-label={t('Handle {n}: {x}, {y}. Arrow keys move it.', { n: k + 1, x: curve[k * 2], y: curve[k * 2 + 1] })}
            className="absolute size-4 -translate-1/2 cursor-grab touch-none rounded-full border-2 border-stop bg-background shadow outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
            style={{ left: `${curve[k * 2] * 100}%`, top: `${((TOP - curve[k * 2 + 1]) / TALL) * 100}%` }}
            onPointerDown={(e) => { if (!e.button) { held.current = k; e.currentTarget.setPointerCapture(e.pointerId) } }} onPointerMove={move} onKeyDown={(e) => key(e, k)}
          />
        ))}
      </div>
    </div>
  )
}

/** One of the four numbers. It counts once it is finished. */
function Value({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const done = () => {
    const n = Number(text.replace(',', '.'))
    if (text.trim() && Number.isFinite(n)) onChange(n)
    setText(String(value))
  }
  return <Input aria-label={label} title={label} value={text} inputMode="decimal" className="h-7 px-2 text-xs tabular-nums md:text-xs" onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && done()} />
}

const Pick = ({ curve, on, onClick, children }: { curve: Bezier; on: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button" onClick={onClick} aria-pressed={on}
    className={cn('flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border px-1.5 text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50', on && 'border-stop bg-stop/12')}
  >
    <svg viewBox={`-0.1 ${TOP - 1.25} 1.2 1.5`} className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="0.12" strokeLinecap="round" aria-hidden><path d={path(curve)} /></svg>
    <span className="truncate">{children}</span>
  </button>
)

/** Everything about a curve of your own, in a window of its own. Changes count right away. */
export function CurveDialog({ easing, seconds, onChange }: { easing: Easing; seconds: number; onChange: (c: Bezier) => void }) {
  const [own, setOwn] = useOwnCurves()
  const [name, setName] = useState('')
  const [text, setText] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  const { curve } = easing
  const wrong = text !== null && !!text.trim() && !readCurve(text)
  const write = (v: string) => {
    setText(v)
    const c = readCurve(v)
    if (c) onChange(c)
  }
  const keep = (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    setOwn((l) => [...l.filter((c) => c.name !== n), { name: n, curve }].slice(-MOST))
    setName('')
  }
  return (
    <Dialog>
      <DialogTrigger asChild><Button type="button" variant="outline" size="sm" className="w-full"><Spline /> {t('Edit the curve')}</Button></DialogTrigger>
      <DialogContent className="gap-3 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('Your own curve')}</DialogTitle>
          <DialogDescription>{t('Drag the two round handles. Every move from one stop to the next follows this curve.')}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-5">
          <div className="space-y-2">
            <Graph curve={curve} onChange={(c) => { setText(null); onChange(c) }} />
            <div className="grid grid-cols-4 gap-1.5">
              {['x1', 'y1', 'x2', 'y2'].map((label, i) => (
                <Value key={label} label={label} value={curve[i]} onChange={(v) => { setText(null); onChange(cleanCurve(curve.map((old, k) => (k === i ? v : old)))!) }} />
              ))}
            </div>
          </div>
          <div className="min-w-0 space-y-3">
            <CurveView easing={easing} seconds={seconds} always className="h-16" />
            <div className="space-y-1.5">
              <Heading>{t('Copy from Framer, Figma or CSS')}</Heading>
              <div className="flex gap-1.5">
                <Input
                  aria-label={t('Curve as text')} value={text ?? writeCurve(curve)} onChange={(e) => write(e.target.value)} onBlur={() => setText(null)} onFocus={(e) => e.target.select()}
                  onPaste={(e) => {
                    // A whole curve takes the place of the old one, wherever the cursor is.
                    const c = readCurve(e.clipboardData.getData('text'))
                    if (c) { e.preventDefault(); setText(null); onChange(c) }
                  }}
                  aria-invalid={wrong} spellCheck={false} className="h-7 font-mono text-xs md:text-xs"
                />
                <Button type="button" variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(writeCurve(curve)).then(() => setCopied(true))}>{copied ? <><Check /> {t('Copied')}</> : <><Copy /> {t('Copy')}</>}</Button>
              </div>
              {wrong && <Help className="text-destructive">{t('That needs four numbers, such as 0.44, 0, 0.56, 1')}</Help>}
            </div>
            <div className="space-y-1.5">
              <Heading>{t('Ready-made')}</Heading>
              <div className="grid grid-cols-3 gap-1.5">
                {(Object.entries(CURVES) as [Msg, Bezier][]).map(([k, c]) => <Pick key={k} curve={c} on={same(c, curve)} onClick={() => onChange(c)}>{t(k)}</Pick>)}
              </div>
            </div>
            <div className="space-y-1.5">
              <Heading>{t('My curves')}</Heading>
              {!!own.length && (
                <ul className="grid grid-cols-3 gap-1.5">
                  {own.map((c) => (
                    <li key={c.name} className="flex min-w-0 items-center">
                      <Pick curve={c.curve} on={same(c.curve, curve)} onClick={() => onChange(c.curve)}>{c.name}</Pick>
                      <Button type="button" variant="ghost" size="icon-xs" className="size-5 shrink-0" aria-label={t('Remove {name}', { name: c.name })} onClick={() => setOwn((l) => l.filter((x) => x !== c))}><X /></Button>
                    </li>
                  ))}
                </ul>
              )}
              <form onSubmit={keep} className="flex gap-1.5">
                <Input aria-label={t('Name for this curve')} placeholder={t('Name for this curve')} value={name} maxLength={24} onChange={(e) => setName(e.target.value)} className="h-7 text-xs md:text-xs" />
                <Button type="submit" variant="outline" size="sm" disabled={!name.trim()}><Save /> {t('Save')}</Button>
              </form>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
