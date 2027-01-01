import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronDown, ChevronRight, CircleAlert, Link2, ListPlus, Loader2, Network } from 'lucide-react'
import type { FoundPages } from '../../shared/api'
import { PagerNav, usePager } from './pager'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/client'
import { t } from '@/lib/i18n'
import { count } from '@/lib/utils-format'
import { cn } from '@/lib/utils'

const pathOf = (url: string) => { const p = new URL(url).pathname; try { return decodeURI(p) } catch { return p } }

function Tick({ label, on, some, onChange }: { label: string; on: boolean; some?: boolean; onChange: (on: boolean) => void }) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => { box.current!.indeterminate = !!some && !on }, [some, on])
  return <input ref={box} type="checkbox" aria-label={label} checked={on} onChange={(e) => onChange(e.target.checked)} className="size-4 shrink-0 accent-(--stop)" />
}

/** Finds all pages of a website, to tick the ones that should go in the list. */
export function PagesDialog({ first, onAdd }: { /** The link to begin with. */ first: string; onAdd: (urls: string[]) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button type="button" variant="outline" size="xs"><Network /> {t('Find all pages of a site')}</Button></DialogTrigger>
      <DialogContent className="flex h-[min(38rem,calc(100dvh-1.5rem))] flex-col gap-3 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('Find all pages of a site')}</DialogTitle>
          <DialogDescription>{t('Looks at the site’s own list of pages and at the links on the page you enter.')}</DialogDescription>
        </DialogHeader>
        <Finder first={first} onAdd={(urls) => { onAdd(urls); setOpen(false) }} />
      </DialogContent>
    </Dialog>
  )
}

/** More single pages than this are folded, too. Otherwise the groups would be out of sight. */
const MANY = 20

type Row = { kind: 'group'; name: string; urls: string[] } | { kind: 'page'; url: string; inside: boolean }

function Finder({ first, onAdd }: { first: string; onAdd: (urls: string[]) => void }) {
  const [url, setUrl] = useState(first)
  const [found, setFound] = useState<FoundPages | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set())
  const stop = useRef<AbortController>(null)
  useEffect(() => () => stop.current?.abort(), [])
  const find = async (e: FormEvent) => {
    e.preventDefault()
    // This window is drawn outside the page, but for React it's still inside.
    e.stopPropagation()
    stop.current?.abort()
    const now = (stop.current = new AbortController())
    setBusy(true)
    setProblem(null)
    setFound(null)
    try {
      const f = await api.sitePages(url, now.signal)
      if (now.signal.aborted) return
      setFound(f)
      setTicked(new Set(f.groups.flatMap((g) => g.chosen)))
      setUnfolded(new Set())
      pager.setPage(0)
    } catch (err) {
      if (!now.signal.aborted) setProblem((err as Error).message)
    } finally {
      if (!now.signal.aborted) setBusy(false)
    }
  }
  const tick = (urls: string[], on: boolean) => setTicked((old) => { const next = new Set(old); for (const u of urls) if (on) next.add(u); else next.delete(u); return next })
  const rows: Row[] = (found?.groups ?? []).flatMap((g): Row[] => {
    const grouped = !!g.name || (g.urls.length > MANY && found!.groups.length > 1)
    const pages = g.urls.map((u) => ({ kind: 'page' as const, url: u, inside: grouped }))
    return grouped ? [{ kind: 'group', name: g.name, urls: g.urls }, ...(unfolded.has(g.name) ? pages : [])] : pages
  })
  const pager = usePager<HTMLUListElement>(rows.length, 1.875)
  const all = found?.groups.flatMap((g) => g.urls) ?? []
  return (
    <>
      <form onSubmit={find} className="flex gap-2">
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={url} onChange={(e) => setUrl(e.target.value)} aria-label={t('Link to the site')} placeholder="example.com" inputMode="url" spellCheck={false} className="h-9 pl-8" />
        </div>
        <Button type="submit" size="lg" disabled={busy || !url.trim()}>{busy && <Loader2 className="animate-spin" />} {t('Find pages')}</Button>
      </form>
      {found && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{t(found.total === 1 ? '{n} page on {site}' : '{n} pages on {site}', { n: count(found.total) + (found.more ? '+' : ''), site: found.site })}</span>
          <Button type="button" variant="ghost" size="xs" className="ml-auto" onClick={() => setTicked(new Set(all))} disabled={ticked.size === all.length}>{t('Tick all')}</Button>
          <Button type="button" variant="ghost" size="xs" onClick={() => setTicked(new Set())} disabled={!ticked.size}>{t('Untick all')}</Button>
        </div>
      )}
      <ul ref={pager.box} aria-label={t('Pages that were found')} className={cn('min-h-0 flex-1 overflow-hidden', !found && 'grid place-items-center')}>
        {!found && (
          <li className="max-w-sm text-center text-sm text-balance text-muted-foreground" role={problem ? 'alert' : 'status'}>
            {problem ? <span className="flex items-start gap-2 text-left text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" /> {problem}</span>
              : busy ? t('Looking for pages… This takes about ten seconds.') : t('Pages that nothing links to can’t be found.')}
          </li>
        )}
        {rows.slice(pager.from, pager.to).map((r) => {
          if (r.kind === 'page') {
            return (
              <li key={r.url} className={cn('flex h-7.5 items-center border-b text-sm', r.inside && 'pl-6')}>
                <label className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 px-1 hover:bg-muted/60" title={r.url}>
                  <Tick label={pathOf(r.url)} on={ticked.has(r.url)} onChange={(on) => tick([r.url], on)} /> <span className="truncate">{pathOf(r.url)}</span>
                </label>
              </li>
            )
          }
          const on = r.urls.filter((u) => ticked.has(u)).length
          const open = unfolded.has(r.name)
          const name = r.name || t('Single pages')
          return (
            <li key={r.name} className="flex h-7.5 items-center gap-2 border-b px-1 text-sm">
              <Tick label={t('All of {name}', { name })} on={on === r.urls.length} some={!!on} onChange={(v) => tick(r.urls, v)} />
              <button
                type="button" aria-expanded={open} className="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded text-left font-medium outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                onClick={() => setUnfolded((old) => { const next = new Set(old); if (open) next.delete(r.name); else next.add(r.name); return next })}
              >
                <span className="truncate">{name}</span>
                <span className="ml-auto shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{t(r.name ? '{a} of {b} similar pages' : '{a} of {b} pages', { a: on, b: r.urls.length })}</span>
                {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
              </button>
            </li>
          )
        })}
      </ul>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <PagerNav {...pager} />
        <Button type="button" size="lg" className="ml-auto" disabled={!ticked.size} onClick={() => onAdd(all.filter((u) => ticked.has(u)))}>
          <ListPlus /> {ticked.size ? t(ticked.size === 1 ? 'Add {n} link to the list' : 'Add {n} links to the list', { n: ticked.size }) : t('Add to the list')}
        </Button>
      </div>
    </>
  )
}
