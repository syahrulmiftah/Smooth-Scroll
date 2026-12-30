import { useEffect, useRef, useState } from 'react'
import { Ban, CircleAlert, CircleCheck, Clock, Film, FolderOpen, Monitor, Play, Plus, RotateCcw, Smartphone, Square, Tablet, X } from 'lucide-react'
import { toast } from 'sonner'
import { bulkSettings, MAX_BULK, splitLinks, type BulkItem, type BulkState } from '../../shared/bulk'
import { LIMITS, shapeOf, type Settings } from '../../shared/timeline'
import { api } from '@/lib/client'
import { desktop } from '@/lib/desktop'
import { speed, useBulkPrefs } from '@/lib/storage'
import { about, secs, size } from '@/lib/utils-format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Choice, Heading, SliderField } from './field'
import { Bar, LivePicture, Making } from './loading'
import { MotionPanel } from './motion-panel'
import { CleanField, FormatField, RateField, SCREENS } from './output-panel'

/** The list that is being made. Lives above the screen, so it goes on while you look at something else. */
export function useBulk() {
  const [state, setState] = useState<BulkState | null>(null)
  const running = !!state?.running
  const id = state?.id
  useEffect(() => { api.bulk.latest().then((b) => b && setState(b), () => {}) }, [])
  useEffect(() => {
    if (!id || !running) return
    let live = true
    let timer = 0
    const ask = async () => {
      try {
        const b = await api.bulk.state(id)
        if (!live) return
        setState(b)
        if (!b.running) {
          const ok = b.items.filter((i) => i.state.status === 'done').length
          const bad = b.items.filter((i) => i.state.status === 'error').length
          if (ok || bad) desktop?.notify(bad ? 'Your videos are finished, with problems' : 'Your videos are ready', `${ok} of ${b.items.length} videos were made.`)
        }
      } catch (e) {
        if (!live) return
        toast.error((e as Error).message)
        setState(null)
        return
      }
      if (live) timer = window.setTimeout(ask, 500)
    }
    void ask()
    return () => { live = false; clearTimeout(timer) }
  }, [id, running])
  const items = state?.items ?? []
  const over = items.filter((i) => !['waiting', 'opening', 'recording', 'finishing'].includes(i.state.status)).length
  const now = state ? items[state.at]?.state.progress ?? 0 : 0
  return {
    state, setState,
    done: items.filter((i) => i.state.status === 'done').length,
    progress: running ? (over + now) / items.length : null,
  }
}
type BulkHook = ReturnType<typeof useBulk>

const NAMES: Record<number, string> = { [SCREENS.phone]: 'Phone', [SCREENS.tablet]: 'Tablet', [SCREENS.computer]: 'Computer' }
const screenName = (w: number) => (NAMES[w] ? `${NAMES[w]}, ${w} px` : `${w} px`)
const short = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

export function BulkScreen({ bulk, settings, set }: { bulk: BulkHook; settings: Settings; set: (p: Partial<Settings>) => void }) {
  const [prefs, setPrefs] = useBulkPrefs()
  const [starting, setStarting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const links = splitLinks(prefs.links)
  const count = links.length * prefs.screens.length
  // Pages differ, so this counts on every video being as long as it can be.
  const most = links.length * prefs.screens.reduce((sum, w) => {
    const s = bulkSettings(settings, w, prefs.fit)
    const { width, height } = shapeOf(s)
    const kind = s.format === 'custom' ? `${width}x${height}` : s.format
    return sum + 15 + speed.estimate(kind, s.fps * (s.maxClip + 2 * s.still), width * height)
  }, 0)

  const start = async () => {
    setStarting(true)
    setProblem(null)
    try {
      bulk.setState(await api.bulk.start({ ...prefs, settings }))
    } catch (e) {
      setProblem((e as Error).message)
    } finally {
      setStarting(false)
    }
  }

  return (
    <main className="mt-3 grid items-start gap-4 lg:grid-cols-[250px_minmax(0,1fr)_270px]">
      <section aria-label="Motion" className="order-2 rounded-xl border bg-card p-4 lg:order-1"><MotionPanel s={settings} set={set} /></section>
      <section aria-label="Videos" className="order-1 min-w-0 rounded-xl border bg-card p-4 lg:order-2">
        {bulk.state ? <Queue bulk={bulk} state={bulk.state} /> : (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <Heading value={links.length ? `${links.length} link${links.length === 1 ? '' : 's'}` : undefined}>Website links</Heading>
              <Textarea
                aria-label="Website links" value={prefs.links} onChange={(e) => setPrefs((p) => ({ ...p, links: e.target.value }))} spellCheck={false}
                placeholder={'example.com\nexample.com/pricing\nanother-site.com'} className="max-h-96 min-h-56 font-mono text-sm"
              />
              <p className="text-xs text-muted-foreground">One per line. You can paste a column from a spreadsheet.</p>
            </div>
            {problem && <p role="alert" className="flex gap-2 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" /> {problem}</p>}
            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              <Button size="lg" onClick={start} disabled={starting || !count || count > MAX_BULK}><Film /> {count ? `Make ${count} video${count === 1 ? '' : 's'}` : 'Make videos'}</Button>
              <p className="text-sm text-muted-foreground tabular-nums">
                {count > MAX_BULK ? `${MAX_BULK} videos at a time is the most.`
                  : count ? `${links.length} link${links.length === 1 ? '' : 's'} × ${prefs.screens.length} screen${prefs.screens.length === 1 ? '' : 's'}, at most ${about(most)}`
                    : links.length ? 'Choose at least one screen.' : ''}
              </p>
            </div>
          </div>
        )}
      </section>
      <section aria-label="Screens and format" className="order-3 space-y-6 rounded-xl border bg-card p-4">
        <ScreensField value={prefs.screens} onChange={(screens) => setPrefs((p) => ({ ...p, screens }))} />
        <FormatField s={settings} set={set} fit={{ on: prefs.fit, set: (fit) => setPrefs((p) => ({ ...p, fit })) }} />
        <div className="space-y-4">
          <Choice
            label="Pauses" value={settings.pauseMode === 'own' ? 'sections' : settings.pauseMode} onChange={(pauseMode) => set({ pauseMode })}
            help={{ none: 'One continuous scroll from top to bottom.', sections: 'Stops where each section begins.', own: 'Stops where each section begins.', even: 'Stops spread evenly along the page.' }[settings.pauseMode]}
            options={[{ value: 'none', label: 'No pauses' }, { value: 'sections', label: 'Each section' }, { value: 'even', label: 'Evenly' }]}
          />
          {settings.pauseMode === 'even' && <SliderField label="Number of pauses" value={settings.evenCount} shown={String(settings.evenCount)} limits={LIMITS.evenCount} onChange={(evenCount) => set({ evenCount })} />}
          {settings.pauseMode !== 'none' && <SliderField label="Pause length" value={settings.pauseLength} shown={secs(settings.pauseLength)} limits={LIMITS.pauseLength} onChange={(pauseLength) => set({ pauseLength })} />}
        </div>
        <RateField s={settings} set={set} />
        <CleanField s={settings} set={set} />
      </section>
    </main>
  )
}

function ScreensField({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const [text, setText] = useState('')
  const presets = Object.values(SCREENS) as number[]
  const own = value.filter((w) => !presets.includes(w))
  const sorted = (l: number[]) => [...new Set(l)].sort((a, b) => a - b)
  const add = () => {
    const more = (text.match(/\d+/g) ?? []).map((n) => Math.min(LIMITS.screen.max, Math.max(LIMITS.screen.min, +n)))
    if (more.length) onChange(sorted([...value, ...more]))
    setText('')
  }
  return (
    <div className="space-y-2.5">
      <Heading value={value.length ? `${value.length} chosen` : undefined}>Screens</Heading>
      <ToggleGroup
        type="multiple" variant="outline" spacing={2} aria-label="Screens" className="grid w-full grid-cols-3" value={value.filter((w) => presets.includes(w)).map(String)}
        onValueChange={(v) => onChange(sorted([...v.map(Number), ...own]))}
      >
        {([['Phone', SCREENS.phone, Smartphone], ['Tablet', SCREENS.tablet, Tablet], ['Computer', SCREENS.computer, Monitor]] as const).map(([name, w, Icon]) => (
          <ToggleGroupItem key={w} value={String(w)} aria-label={name} className="h-auto w-full flex-col gap-0.5 px-1 py-2 data-[state=on]:border-stop data-[state=on]:bg-stop/12 data-[state=on]:text-foreground">
            <Icon /> <span>{name}</span> <span className="text-xs font-normal text-muted-foreground tabular-nums">{w}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {!!own.length && (
        <ul className="flex flex-wrap gap-1.5">
          {own.map((w) => (
            <li key={w} className="flex items-center gap-1 rounded-md border border-stop bg-stop/12 py-0.5 pr-0.5 pl-2 text-sm tabular-nums">
              {w} px <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${w} px`} onClick={() => onChange(value.filter((x) => x !== w))}><X /></Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          aria-label="Other widths" placeholder="Or type 360 1024" value={text} onChange={(e) => setText(e.target.value)} inputMode="numeric"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} onBlur={add} className="tabular-nums"
        />
        <Button type="button" variant="outline" size="icon" aria-label="Add this width" onClick={add}><Plus /></Button>
      </div>
      <p className="text-xs text-balance text-muted-foreground">Every link is recorded once for each screen.</p>
    </div>
  )
}

function Queue({ bulk, state }: { bulk: BulkHook; state: BulkState }) {
  const { items, running } = state
  const now = items[state.at]
  const failed = items.filter((i) => i.state.status === 'error').length
  const again = items.some((i) => i.state.status === 'error' || i.state.status === 'cancelled')
  const [stopping, setStopping] = useState(false)
  useEffect(() => { if (!running) setStopping(false) }, [running])
  const stop = () => { setStopping(true); void api.bulk.cancel(state.id).catch(() => setStopping(false)) }
  const retry = async () => {
    try { bulk.setState(await api.bulk.retry(state.id)) } catch (e) { toast.error((e as Error).message) }
  }
  // Keeps the row that is being made in sight, inside its own list only.
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const row = list.current?.children[state.at] as HTMLElement | undefined
    if (row) list.current!.scrollTo({ top: row.offsetTop - list.current!.clientHeight / 3, behavior: 'smooth' })
  }, [state.at])
  return (
    <div className="space-y-4">
      {running ? (
        <>
          <div className="space-y-2" role="status">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-medium">{stopping ? 'Stopping…' : now ? `Making video ${state.at + 1} of ${items.length}` : 'Waiting for the previous video…'}</p>
              <p className="text-sm text-muted-foreground tabular-nums">{state.secondsLeft === undefined ? 'Working out the time' : `${about(state.secondsLeft)} left in total`}</p>
            </div>
            <Bar value={bulk.progress ?? 0} label="All videos" />
          </div>
          {now && (
            <div className="flex gap-4 rounded-lg border p-3">
              <div className="relative h-36 max-w-56 shrink-0 overflow-hidden rounded-md bg-muted" style={{ aspectRatio: `${now.width} / ${now.height}` }}>
                {!!now.state.live && <LivePicture key={state.at} src={api.bulk.live(state.id, `${state.at}-${now.state.live}`)} />}
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                <p className="truncate text-sm"><b className="font-medium">{short(now.url)}</b> <span className="text-muted-foreground">{screenName(now.screen)}</span></p>
                <Making key={state.at} job={now.state} fps={state.fps} />
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="flex items-center gap-2" role="status">
          {failed ? <CircleAlert className="size-8 shrink-0 text-destructive" aria-hidden /> : <CircleCheck className="size-8 shrink-0 animate-in text-stop zoom-in-50" aria-hidden />}
          <div className="min-w-0 text-sm">
            <p className="font-medium">{bulk.done === items.length ? `All ${items.length} videos are ready.` : `${bulk.done} of ${items.length} videos are ready.`}{failed ? ` ${failed} couldn’t be made.` : ''}</p>
            {!!bulk.done && <p className="text-xs break-all text-muted-foreground">Saved in {state.folder}</p>}
          </div>
        </div>
      )}
      <ol ref={list} aria-label="Videos" className="relative max-h-[26rem] divide-y overflow-y-auto rounded-lg border">
        {items.map((i, n) => <Row key={n} item={i} href={api.bulk.video(state.id, n)} />)}
      </ol>
      <div className="flex flex-wrap gap-2">
        {running ? <Button variant="outline" size="lg" onClick={stop} disabled={stopping}><Square /> Stop</Button> : (
          <>
            {desktop && !!bulk.done && <Button size="lg" onClick={() => desktop!.folder()}><FolderOpen /> Open folder</Button>}
            {again && <Button size="lg" variant="outline" onClick={retry}><RotateCcw /> Try the rest again</Button>}
            <Button size="lg" variant="outline" onClick={() => bulk.setState(null)}><Plus /> New list</Button>
          </>
        )}
      </div>
    </div>
  )
}

function Row({ item, href }: { item: BulkItem; href: string }) {
  const { status, progress, error, bytes } = item.state
  const busy = status === 'opening' || status === 'recording' || status === 'finishing'
  const says = {
    waiting: 'Waiting', opening: 'Opening the page', recording: `${Math.floor(progress * 100)}%`, finishing: 'Finishing',
    done: [item.duration && secs(item.duration), bytes && size(bytes)].filter(Boolean).join(' · '), cancelled: 'Stopped', error: 'Failed',
  }[status]
  return (
    <li className={cn('flex min-h-12 items-center gap-3 px-3 py-2 text-sm', busy && 'bg-stop/8')} aria-current={busy || undefined}>
      <span className="shrink-0" aria-hidden>
        {status === 'done' ? <CircleCheck className="size-4 text-stop" /> : status === 'error' ? <CircleAlert className="size-4 text-destructive" />
          : status === 'cancelled' ? <Ban className="size-4 text-muted-foreground" /> : busy ? <i className="block size-4 animate-spin rounded-full border-2 border-stop/25 border-t-stop motion-reduce:animate-none" />
            : <Clock className="size-4 text-muted-foreground" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate" title={item.url}>{short(item.url)}</p>
        {error ? <p className="text-xs text-destructive">{error}</p> : <p className="text-xs text-muted-foreground tabular-nums">{screenName(item.screen)} → {item.width}×{item.height}</p>}
      </div>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{says}</span>
      {status === 'done' && item.name && (desktop
        ? <Button variant="ghost" size="icon-sm" aria-label={`Open ${item.name}`} onClick={() => desktop!.open(item.name!)}><Play /></Button>
        : <Button asChild variant="ghost" size="icon-sm"><a href={href} target="_blank" rel="noreferrer" aria-label={`Open ${item.name}`}><Play /></a></Button>)}
    </li>
  )
}
