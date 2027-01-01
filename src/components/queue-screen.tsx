import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clapperboard, Clock, FolderOpen, Pencil, Play, RotateCcw, Square, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import type { QueueItem, QueueState } from '../../shared/queue'
import { FORMATS, type PauseMode } from '../../shared/timeline'
import { Heading } from './field'
import { expected } from './links-screen'
import { Bar, LivePicture, madeOf, Making } from './loading'
import { screenName } from './settings-panel'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/client'
import { desktop } from '@/lib/desktop'
import { t, translate, type Msg } from '@/lib/i18n'
import { speed } from '@/lib/storage'
import { about, secs, size } from '@/lib/utils-format'
import { cn } from '@/lib/utils'

const EMPTY: QueueState = { folder: '', running: false, at: null, items: [] }

/** The queue lives above the screens, so it goes on whatever you are looking at. */
export function useQueue() {
  const [state, setState] = useState(EMPTY)
  const { running, items, at } = state
  useEffect(() => { api.queue.state().then(setState, () => {}) }, [])
  const known = useRef<QueueItem[]>([])
  useEffect(() => {
    // Every finished video makes the next guess of the time better.
    for (const i of items) {
      const before = known.current.find((x) => x.id === i.id)
      if (i.state.status === 'done' && before && before.state.status !== 'done' && i.took && i.state.frames) speed.learn(i.settings, i.state.frames, i.took)
    }
    known.current = items
  }, [items])
  useEffect(() => {
    if (!running) return
    let live = true
    let timer = 0
    const ask = async () => {
      try {
        const q = await api.queue.state()
        if (!live) return
        setState(q)
        if (!q.running) {
          const ok = q.items.filter((i) => i.state.status === 'done').length
          const bad = q.items.some((i) => i.state.status === 'error')
          if (!q.items.some((i) => i.state.status === 'waiting') && ok) {
            desktop?.notify(bad ? t('Your videos are finished, with problems') : t('Your videos are ready'), t('{a} of {b} videos were made.', { a: ok, b: q.items.length }))
          }
        }
      } catch (e) {
        if (!live) return
        toast.error((e as Error).message)
        setState((q) => ({ ...q, running: false, at: null }))
        return
      }
      if (live) timer = window.setTimeout(ask, 500)
    }
    timer = window.setTimeout(ask, 300)
    return () => { live = false; clearTimeout(timer) }
  }, [running])
  const waiting = items.filter((i) => i.state.status === 'waiting' && i.id !== at)
  const now = items.find((i) => i.id === at)
  const done = items.filter((i) => i.state.status === 'done').length
  const failed = items.filter((i) => i.state.status === 'error').length
  // Time that is left for one video, as measured, or as expected while its page is still opening.
  const left = now ? now.state.secondsLeft ?? expected(now.settings, now.duration) : 0
  return {
    state, setState, now, done, failed, waiting: waiting.length, secondsToGo: waiting.reduce((sum, i) => sum + expected(i.settings, i.duration), left),
    progress: running ? (done + failed + (now ? madeOf(now.state) : 0)) / Math.max(1, items.length) : null,
  }
}
export type QueueHook = ReturnType<typeof useQueue>

const short = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
const PAUSES: Record<PauseMode, Msg> = { none: 'No pauses', sections: 'Each section', even: 'Evenly', own: 'Your own spots' }

export function QueueScreen({ queue, onEdit, onMore }: { queue: QueueHook; onEdit: (item: QueueItem) => void; onMore: () => void }) {
  const { state: { items, running, folder }, now } = queue
  const [busy, setBusy] = useState(false)
  const run = async (what: () => Promise<QueueState>) => {
    setBusy(true)
    try { queue.setState(await what()) } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  // The newest batch is the one people want to open.
  const last = useMemo(() => items.filter((i) => i.folder).sort((a, b) => a.batch!.localeCompare(b.batch!)).at(-1)?.folder, [items])
  const move = () => run(async () => {
    const { folder: to, error } = await desktop!.chooseFolder()
    if (error) throw new Error(translate(error))
    if (to) toast.success(t('New videos will go to {folder}', { folder: to }))
    return api.queue.state()
  })
  const at = now ? items.indexOf(now) : -1
  return (
    <main className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_21rem] gap-3">
      <section aria-label={t('Queue')} className="flex min-h-0 min-w-0 flex-col gap-3 rounded-xl border bg-card p-3">
        {items.length ? <List queue={queue} onEdit={onEdit} onRemove={(id) => void run(() => api.queue.remove(id))} onClear={(what) => void run(() => api.queue.clear(what))} /> : (
          <div className="grid flex-1 content-center justify-items-center gap-3 text-center text-sm">
            <Clapperboard className="size-8 text-muted-foreground" aria-hidden />
            <div>
              <p className="font-medium">{t('The queue is empty')}</p>
              <p className="mt-1 max-w-xs text-balance text-muted-foreground">{t('Set up a website and add it here. Do that for as many as you like, then render them all at once.')}</p>
            </div>
            <Button variant="outline" onClick={onMore}>{t('Set up a website')}</Button>
          </div>
        )}
      </section>

      <section aria-label={t('Render')} className="flex min-h-0 flex-col gap-3 rounded-xl border bg-card p-3">
        {now ? (
          <>
            <Heading value={t('{a} of {b}', { a: at + 1, b: items.length })}>{t('Rendering')}</Heading>
            <div className="[container-type:size] grid min-h-0 flex-1 place-items-center">
              <div className="relative overflow-hidden rounded-md border bg-muted" style={{ aspectRatio: `${now.width} / ${now.height}`, width: `min(100cqw, 100cqh * ${now.width / now.height})` }}>
                {!!now.state.live && <LivePicture key={now.id} src={api.queue.live(`${now.id}-${now.state.live}`)} />}
              </div>
            </div>
            <p className="truncate text-sm font-medium" title={now.url}>{short(now.url)}</p>
            <Making key={now.id} job={now.state} fps={now.settings.fps} />
          </>
        ) : (
          <div className="grid flex-1 content-center gap-1 text-center" role="status">
            {queue.waiting ? (
              <>
                <p className="text-4xl font-semibold tracking-tight tabular-nums">{queue.waiting}</p>
                <p className="text-sm">{t(queue.waiting === 1 ? 'video waiting' : 'videos waiting')}</p>
                <p className="text-sm text-muted-foreground tabular-nums">{t('Takes {time} to make', { time: about(queue.secondsToGo) })}</p>
              </>
            ) : items.length ? (
              <>
                {queue.failed ? <CircleAlert className="mx-auto size-8 text-destructive" aria-hidden /> : <CircleCheck className="mx-auto size-8 animate-in text-stop zoom-in-50" aria-hidden />}
                <p className="mt-1 text-sm font-medium">{queue.done === items.length ? t('All videos are ready.') : t('{a} of {b} videos are ready.', { a: queue.done, b: items.length })}</p>
                {!!queue.failed && <p className="text-sm text-muted-foreground">{t('{n} couldn’t be made.', { n: queue.failed })}</p>}
              </>
            ) : <p className="text-sm text-balance text-muted-foreground">{t('What is being rendered shows up here.')}</p>}
          </div>
        )}
        <div className="space-y-2.5 border-t pt-3">
          {running && (
            <div className="space-y-1.5">
              <p className="flex justify-between text-xs text-muted-foreground tabular-nums"><span>{t('All videos')}</span><span>{t('{time} left in total', { time: about(queue.secondsToGo) })}</span></p>
              <Bar value={queue.progress ?? 0} label={t('All videos')} />
            </div>
          )}
          {folder && (
            <div className="text-xs text-muted-foreground">
              <div className="flex items-center justify-between gap-2">
                <span>{t('Every render gets its own folder in')}</span>
                {desktop && <Button size="xs" variant="outline" disabled={busy || running} onClick={() => void move()}>{t('Change folder')}</Button>}
              </div>
              <p className="line-clamp-2 break-all text-foreground" title={folder}>{folder}</p>
            </div>
          )}
          <div className="flex gap-2">
            {running ? <Button size="lg" variant="outline" className="flex-1" disabled={busy} onClick={() => void run(api.queue.stop)}><Square /> {t('Stop')}</Button>
              : queue.waiting || !queue.failed ? <Button size="lg" className="flex-1" disabled={busy || !queue.waiting} onClick={() => void run(() => api.queue.start())}><Clapperboard /> {queue.waiting > 1 ? t('Render all {n}', { n: queue.waiting }) : t('Render')}</Button>
                : <Button size="lg" className="flex-1" disabled={busy} onClick={() => void run(() => api.queue.start(true))}><RotateCcw /> {t('Try the failed ones again')}</Button>}
            {desktop && last && <Button size="lg" variant="outline" onClick={() => desktop!.folder(last)}><FolderOpen /> {t('Open folder')}</Button>}
          </div>
        </div>
      </section>
    </main>
  )
}

/** As many videos as fit on the screen, and pages for the rest. */
function List({ queue, onEdit, onRemove, onClear }: { queue: QueueHook; onEdit: (i: QueueItem) => void; onRemove: (id: string) => void; onClear: (what: 'done' | 'all') => void }) {
  const { state: { items, at } } = queue
  const box = useRef<HTMLOListElement>(null)
  const [fits, setFits] = useState(1)
  useEffect(() => {
    const el = box.current!
    const measure = () => setFits(Math.max(1, Math.floor(el.clientHeight / (3.25 * parseFloat(getComputedStyle(document.documentElement).fontSize)))))
    const o = new ResizeObserver(measure)
    o.observe(el)
    return () => o.disconnect()
  }, [])
  const pages = Math.max(1, Math.ceil(items.length / fits))
  const [wanted, setPage] = useState(0)
  const page = Math.min(wanted, pages - 1)
  // Follows the video that is being made.
  const index = items.findIndex((i) => i.id === at)
  useEffect(() => { if (index >= 0) setPage(Math.floor(index / fits)) }, [index, fits])
  const from = page * fits
  return (
    <>
      <div className="flex h-7 items-center gap-2">
        <Heading>{t(items.length === 1 ? '{n} video' : '{n} videos', { n: items.length })}</Heading>
        <div className="ml-auto flex gap-1">
          {!!queue.done && <Button variant="ghost" size="sm" onClick={() => onClear('done')}>{t('Clear finished')}</Button>}
          <Button variant="ghost" size="sm" onClick={() => onClear('all')} disabled={items.length === 1 && index === 0}><Trash2 /> {t('Remove all')}</Button>
        </div>
      </div>
      <ol ref={box} aria-label={t('Videos')} className="min-h-0 flex-1 overflow-hidden">
        {items.slice(from, from + fits).map((i, n) => <Row key={i.id} n={from + n + 1} item={i} busy={i.id === at} onEdit={() => onEdit(i)} onRemove={() => onRemove(i.id)} />)}
      </ol>
      {pages > 1 && (
        <nav aria-label={t('Pages')} className="flex items-center justify-center gap-2 text-sm text-muted-foreground tabular-nums">
          <Button variant="outline" size="icon-sm" aria-label={t('Previous page')} disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft /></Button>
          {t('{a} to {b} of {c}', { a: from + 1, b: Math.min(items.length, from + fits), c: items.length })}
          <Button variant="outline" size="icon-sm" aria-label={t('Next page')} disabled={page >= pages - 1} onClick={() => setPage(page + 1)}><ChevronRight /></Button>
        </nav>
      )}
    </>
  )
}

function Row({ item, n, busy, onEdit, onRemove }: { item: QueueItem; n: number; busy: boolean; onEdit: () => void; onRemove: () => void }) {
  const { settings: s, state: { status, error, bytes } } = item
  const { file } = item
  const extras = [s.preloader && t('preloader'), ...(s.pauseMode === 'none' ? [] : [s.clips && t('clips'), s.pictures !== 'none' && s.pictures.toUpperCase()])].filter(Boolean)
  const details = [
    `${screenName(s.screen)} → ${s.format === 'custom' ? '' : `${FORMATS[s.format].label.split(' · ')[0]}, `}${item.width}×${item.height}`, `${s.fps} fps`, t(PAUSES[s.pauseMode]), ...extras.map((x) => `+ ${x}`),
  ].join(' · ')
  const says = busy ? (status === 'recording' ? `${Math.floor(madeOf(item.state) * 100)}%` : status === 'finishing' ? t('Finishing') : t('Opening the page'))
    : status === 'done' ? [item.duration && secs(item.duration), bytes && size(bytes)].filter(Boolean).join(' · ')
      : status === 'error' ? t('Failed') : item.duration ? secs(item.duration) : ''
  return (
    <li className={cn('flex h-13 items-center gap-3 border-b px-2 text-sm', busy && 'rounded-md border-transparent bg-stop/8')} aria-current={busy || undefined}>
      <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{n}</span>
      <span className="shrink-0" aria-hidden>
        {busy ? <i className="block size-4 animate-spin rounded-full border-2 border-stop/25 border-t-stop motion-reduce:animate-none" />
          : status === 'done' ? <CircleCheck className="size-4 text-stop" /> : status === 'error' ? <CircleAlert className="size-4 text-destructive" /> : <Clock className="size-4 text-muted-foreground" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium" title={item.url}>{short(item.url)}</p>
        {error ? <p className="truncate text-xs text-destructive" title={translate(error)}>{translate(error)}</p> : <p className="truncate text-xs text-muted-foreground tabular-nums" title={details}>{details}</p>}
      </div>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{says}</span>
      <div className="flex w-22 shrink-0 justify-end">
        {status === 'done' && file && (desktop ? (
          <>
            <Button variant="ghost" size="icon-sm" aria-label={t('Open {name}', { name: item.name! })} title={t('Play the video')} onClick={() => desktop!.open(file)}><Play /></Button>
            <Button variant="ghost" size="icon-sm" aria-label={t('Show {name} in its folder', { name: item.name! })} title={t('Show in folder')} onClick={() => desktop!.show(file)}><FolderOpen /></Button>
          </>
        ) : <Button asChild variant="ghost" size="icon-sm"><a href={api.queue.video(item.id)} target="_blank" rel="noreferrer" aria-label={t('Open {name}', { name: item.name! })} title={t('Play the video')}><Play /></a></Button>)}
        {!busy && status !== 'done' && <Button variant="ghost" size="icon-sm" aria-label={t('Change video {n}', { n })} title={t('Change the settings')} onClick={onEdit}><Pencil /></Button>}
        <Button variant="ghost" size="icon-sm" aria-label={t('Remove video {n}', { n })} title={t('Remove from the queue')} onClick={onRemove}><X /></Button>
      </div>
    </li>
  )
}
