import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import type { SetupState, ViewState } from '../../shared/api'
import type { ViewKey } from '../../shared/timeline'
import { api } from '@/lib/client'
import { loadTime } from '@/lib/storage'
import { about } from '@/lib/utils-format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

/**
 * Follows `real` smoothly and never goes back. Between two updates it creeps on
 * towards `next`, the point where the current step ends, but never reaches it.
 */
function useSmooth(real: number, next: number) {
  const [shown, setShown] = useState(0)
  const goal = useRef({ real, next })
  goal.current = { real, next }
  useEffect(() => {
    let v = 0
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      const g = goal.current
      v += v < g.real ? (g.real - v) * Math.min(1, dt * 5) : Math.max(0, g.next - v) * dt * 0.04
      setShown(v)
    }, 50)
    return () => clearInterval(timer)
  }, [])
  return shown
}

function useSeconds() {
  const [s, set] = useState(0)
  useEffect(() => {
    const t0 = performance.now()
    const timer = setInterval(() => set(Math.floor((performance.now() - t0) / 1000)), 500)
    return () => clearInterval(timer)
  }, [])
  return s
}

export function Bar({ value, label }: { value: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="relative h-2 overflow-hidden rounded-full bg-foreground/10">
      <div className="absolute inset-y-0 left-0 overflow-hidden rounded-full bg-stop" style={{ width: `${value * 100}%` }}>
        <i className="absolute inset-0 animate-[glide_1.8s_linear_infinite] bg-linear-to-r from-transparent via-white/50 to-transparent motion-reduce:hidden" />
      </div>
    </div>
  )
}

/** The steps of a job: a tick for what is done, a moving ring for what is going on. */
export function Steps({ steps, at, column }: { steps: string[]; at: number; column?: boolean }) {
  return (
    <ol className={cn('text-xs', column ? 'space-y-1.5' : 'flex flex-wrap gap-x-5 gap-y-1.5')}>
      {steps.map((s, i) => (
        <li key={s} aria-current={i === at ? 'step' : undefined} className={cn('flex items-center gap-1.5 transition-colors', i > at ? 'text-muted-foreground/70' : 'text-foreground', i === at && 'font-medium')}>
          <span className={cn('grid size-4 shrink-0 place-items-center rounded-full border', i < at && 'border-stop bg-stop text-stop-foreground', i === at && 'animate-spin border-2 border-stop/25 border-t-stop motion-reduce:animate-none')}>
            {i < at && <Check className="size-3 animate-in zoom-in-50" strokeWidth={3} />}
          </span>
          {s}
        </li>
      ))}
    </ol>
  )
}

/** Swaps to a new picture only once it has arrived, so it never flickers. */
export function LivePicture({ src, className }: { src: string; className?: string }) {
  const [shown, setShown] = useState<string | null>(null)
  useEffect(() => {
    const img = new Image()
    let live = true
    img.onload = () => live && setShown(src)
    img.src = src
    return () => { live = false }
  }, [src])
  return shown && <img src={shown} alt="" draggable={false} className={cn('absolute inset-0 size-full object-cover object-top select-none', className)} />
}

/** A page made of grey blocks, until the real one can be seen. */
function Sketch() {
  const block = 'rounded-md bg-foreground/8'
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      <div className="space-y-5 p-[6%]">
        <div className="flex items-center gap-3"><i className={cn(block, 'h-4 w-16')} /><i className={cn(block, 'ml-auto h-3 w-10')} /><i className={cn(block, 'h-3 w-10')} /></div>
        <div className={cn(block, 'h-7 w-3/5')} />
        <div className={cn(block, 'h-3 w-2/5')} />
        <div className="grid grid-cols-3 gap-3"><i className={cn(block, 'h-24')} /><i className={cn(block, 'h-24')} /><i className={cn(block, 'h-24')} /></div>
      </div>
      <i className="absolute inset-0 animate-[glide_2s_ease-in-out_infinite] bg-linear-to-r from-transparent via-background/80 to-transparent motion-reduce:hidden" />
    </div>
  )
}

const STEPS = ['Open the site', 'Read the page', 'Find the sections', 'Record the preview']
/** Where each step ends on the whole bar. */
const ENDS = [0.2, 0.45, 0.6, 1]

export function LoadingPage({ pageId, look, view, narrow, flat }: { pageId: string; look: ViewKey; view: ViewState | undefined; narrow: boolean; flat: boolean }) {
  const scan = view?.scan
  const at = view?.height ? 3 : { waiting: 0, opening: 0, reading: 1, sections: 2, done: 3 }[scan?.phase ?? 'waiting']
  const within = at === 3 ? (view?.progress ?? 0) : at === 0 ? 0 : (scan?.progress ?? 0)
  const from = at ? ENDS[at - 1] : 0
  const value = useSmooth(from + (ENDS[at] - from) * within, ENDS[at])
  const seconds = useSeconds()
  const [usual] = useState(loadTime.get)
  const count = view?.sections?.length ?? scan?.found ?? 0
  const says = [
    'Opening the site…',
    'Scrolling through the page so everything loads…',
    scan?.found ? `Looking at section ${scan.found}…` : 'Finding the sections…',
    count ? `Found ${count} section${count === 1 ? '' : 's'}. Recording the live preview…` : 'Recording the live preview…',
  ][at]
  const hint = at === 3 && view?.height
    ? 'You can already change the settings.'
    : seconds > usual * 1.5 + 5 ? 'This page is slower than most. Still working on it.' : `Usually ready in ${about(usual)}`
  return (
    <div className={cn('absolute inset-0', at === 3 && view?.height && 'pointer-events-none')} role="status" aria-label={says}>
      {!view?.height && (
        <>
          <Sketch />
          {!!scan?.live && <LivePicture src={api.file(pageId, look, 'live.jpg', String(scan.live))} className="animate-in fade-in duration-500" />}
          {at > 0 && (
            <i className="absolute inset-x-0 top-0 h-2/5 animate-[scan_2.6s_ease-in-out_infinite_alternate] border-b-2 border-stop bg-linear-to-b from-transparent to-stop/25 motion-reduce:hidden" aria-hidden />
          )}
        </>
      )}
      <div className="absolute inset-x-0 bottom-0 space-y-2.5 border-t bg-background px-4 py-3">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <p key={says} className="animate-in font-medium fade-in slide-in-from-bottom-1">{says}</p>
          <span className="tabular-nums">{Math.floor(value * 100)}%</span>
        </div>
        <Bar value={value} label="Loading the page" />
        <Steps steps={STEPS} at={at} column={narrow} />
        <p className={cn('flex justify-between gap-3 text-xs text-muted-foreground', !flat && !narrow && 'flex-wrap')}><span>{hint}</span><span className="tabular-nums">{seconds} s</span></p>
      </div>
    </div>
  )
}

/** Shown once, while Chrome and ffmpeg are fetched. The app follows when they're in. */
export function Setup({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SetupState | null>(null)
  const [lost, setLost] = useState<string | null>(null)
  const ready = state?.status === 'ready'
  useEffect(() => {
    if (ready) return
    let live = true
    let timer = 0
    const ask = async () => {
      try {
        const s = await api.setup()
        if (live) { setState(s); setLost(null) }
      } catch (e) {
        if (live) setLost((e as Error).message)
      }
      if (live) timer = window.setTimeout(ask, 400)
    }
    void ask()
    return () => { live = false; clearTimeout(timer) }
  }, [ready])
  if (ready) return children
  if (!state && !lost) return null
  return <SetupScreen state={state} lost={lost} />
}

function SetupScreen({ state, lost }: { state: SetupState | null; lost: string | null }) {
  const mb = (n: number) => Math.round(n / 1e6)
  const value = useSmooth(state?.progress ?? 0, Math.min(1, (state?.progress ?? 0) + 0.03))
  const bad = lost ?? (state?.status === 'error' ? state.error : null)
  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center gap-6 px-6">
      <div className="relative h-52 overflow-hidden rounded-xl border bg-muted">
        <Sketch />
        {!bad && <i className="absolute inset-x-0 top-0 h-2/5 animate-[scan_2.6s_ease-in-out_infinite_alternate] border-b-2 border-stop bg-linear-to-b from-transparent to-stop/25 motion-reduce:hidden" aria-hidden />}
      </div>
      <div className="space-y-2">
        <h1 className="text-xl font-semibold tracking-tight">{bad ? 'Setup didn’t finish' : 'Getting ready for the first time'}</h1>
        <p className="text-sm text-muted-foreground">{bad ?? 'The app is fetching the two tools it records with, Chrome and ffmpeg. This happens only once.'}</p>
      </div>
      {bad ? (
        <Button size="lg" onClick={() => void api.setup(true).catch(() => {})}>Try again</Button>
      ) : (
        <div className="space-y-2" role="status">
          <Bar value={value} label="Setting up" />
          <p className="flex justify-between text-sm text-muted-foreground tabular-nums">
            <span>{state?.status === 'unpacking' ? 'Unpacking…' : `${mb(state?.bytes ?? 0)} of ${mb(state?.total ?? 0)} MB`}</span><span>{Math.floor(value * 100)}%</span>
          </p>
        </div>
      )}
    </main>
  )
}

const MAKING = ['Open the page', 'Record every frame', 'Finish the video']
export function Making({ job, fps }: { job: { status: string; progress: number; secondsLeft?: number; frame?: number; frames?: number }; fps: number }) {
  const at = { waiting: 0, opening: 0, recording: 1, finishing: 2 }[job.status] ?? 0
  const value = useSmooth([0, 0.06 + job.progress * 0.91, 0.97][at], [0.06, 0.97, 1][at])
  const says = {
    waiting: 'Waiting for the previous video…', opening: 'Opening the page…', recording: 'Recording frame by frame…', finishing: 'Finishing the video…',
  }[job.status]
  const n = (v = 0) => v.toLocaleString('en-US')
  return (
    <div className="min-w-0 flex-1 space-y-2.5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p key={says} role="status" className="animate-in text-sm font-medium fade-in slide-in-from-bottom-1">{says}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {at === 1 && job.frames ? `Frame ${n(job.frame)} of ${n(job.frames)} · ${((job.frame ?? 0) / fps).toFixed(1)} s of video done` : at === 2 ? 'Almost there' : 'Loading everything before the first frame'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-2xl leading-none font-semibold tracking-tight tabular-nums">{Math.floor(value * 100)}%</p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">{at === 1 && (job.secondsLeft === undefined ? 'Working out the time' : job.secondsLeft < 5 ? 'A few seconds left' : `${about(job.secondsLeft)} left`)}</p>
        </div>
      </div>
      <Bar value={value} label="Making the video" />
      <Steps steps={MAKING} at={at} />
    </div>
  )
}
