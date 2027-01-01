import { useRef, useState, type FormEvent } from 'react'
import { Bookmark, Check, Download, FolderOpen, Pencil, RefreshCw, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Settings } from '../../shared/timeline'
import { describe } from './describe'
import { PagerNav, usePager } from './pager'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { t } from '@/lib/i18n'
import { forAnyPage, freeName, MOST_LETTERS, MOST_SETUPS, openSetup, saveSetup, useSetups, type Setup } from '@/lib/setups'
import type { ListPrefs } from '@/lib/storage'

interface Now { settings: Settings; prefs: ListPrefs; onApply: (s: Setup) => void }

/** All settings under a name, to go back to in one click. */
export function SetupsButton(now: Now) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="ghost" size="sm"><Bookmark /> {t('Setups')}</Button></DialogTrigger>
      <DialogContent className="flex h-[min(32rem,calc(100dvh-1.5rem))] flex-col gap-3 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('Setups')}</DialogTitle>
          <DialogDescription>{t('Save everything that is set right now under a name, and go back to it in one click.')}</DialogDescription>
        </DialogHeader>
        <Setups {...now} onApply={(s) => { now.onApply(s); setOpen(false) }} />
      </DialogContent>
    </Dialog>
  )
}

function Setups({ settings, prefs, onApply }: Now) {
  const [setups, setSetups] = useSetups()
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const pager = usePager<HTMLUListElement>(setups.length, 3.25)
  const same = setups.find((s) => s.name.toLowerCase() === name.trim().toLowerCase())
  const nowAs = (n: string): Setup => ({ name: n, settings: forAnyPage(settings), screens: prefs.screens, fit: prefs.fit })
  /** Changes the list, with a way back. */
  const change = (next: Setup[], message: string) => {
    const before = setups
    setSetups(next)
    toast(message, { action: { label: t('Undo'), onClick: () => setSetups(before) } })
  }
  const replace = (s: Setup) => change(setups.map((x) => (x === s ? nowAs(s.name) : x)), t('“{name}” now has the current settings', { name: s.name }))
  const add = (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    if (same) replace(same)
    else setSetups([nowAs(n), ...setups])
    setName('')
    pager.setPage(0)
  }
  const rename = (s: Setup, to: string) => {
    setRenaming(null)
    const n = to.trim()
    if (n && n !== s.name) setSetups(setups.map((x) => (x === s ? { ...s, name: freeName(n, setups.filter((y) => y !== s)) } : x)))
  }
  const load = async (f?: File) => {
    if (!f) return
    try {
      const s = await openSetup(f)
      const n = freeName(s.name, setups)
      setSetups([{ ...s, name: n }, ...setups])
      pager.setPage(0)
      toast.success(t('“{name}” was added', { name: n }))
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <>
      <form onSubmit={add} className="flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={MOST_LETTERS} aria-label={t('Name for these settings')} placeholder={t('Name for these settings')} className="h-9" />
        <Button type="submit" size="lg" disabled={!name.trim() || (!same && setups.length >= MOST_SETUPS)}>{same ? <RefreshCw /> : <Save />} {same ? t('Replace') : t('Save')}</Button>
      </form>
      <ul ref={pager.box} aria-label={t('Setups')} className="min-h-0 flex-1 overflow-hidden">
        {!setups.length && <li className="grid h-full place-items-center text-center text-sm text-balance text-muted-foreground">{t('Nothing saved yet. Set everything up the way you like it, then give it a name here.')}</li>}
        {setups.slice(pager.from, pager.to).map((s) => (
          <li key={s.name} className="flex h-13 items-center gap-2 border-b px-1">
            <div className="min-w-0 flex-1">
              {renaming === s.name ? (
                <Input
                  autoFocus defaultValue={s.name} maxLength={MOST_LETTERS} aria-label={t('New name for {name}', { name: s.name })} onFocus={(e) => e.target.select()} onBlur={(e) => rename(s, e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') rename(s, e.currentTarget.value); if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null) } }} className="h-7"
                />
              ) : <p className="truncate text-sm font-medium">{s.name}</p>}
              <p className="truncate text-xs text-muted-foreground tabular-nums" title={describe(s.settings, [s.settings.screen], true)}>{describe(s.settings, [s.settings.screen], true)}</p>
            </div>
            <div className="flex shrink-0">
              <Button variant="ghost" size="icon-sm" aria-label={t('Rename {name}', { name: s.name })} title={t('Rename')} onClick={() => setRenaming(s.name)}><Pencil /></Button>
              <Button variant="ghost" size="icon-sm" aria-label={t('Replace {name}', { name: s.name })} title={t('Replace with the current settings')} onClick={() => replace(s)}><RefreshCw /></Button>
              <Button variant="ghost" size="icon-sm" aria-label={t('Save {name} as a file', { name: s.name })} title={t('Save as a file')} onClick={() => void saveSetup(s).catch((e: Error) => toast.error(e.message))}><Download /></Button>
              <Button variant="ghost" size="icon-sm" aria-label={t('Remove {name}', { name: s.name })} title={t('Remove')} onClick={() => change(setups.filter((x) => x !== s), t('“{name}” was removed', { name: s.name }))}><Trash2 /></Button>
            </div>
            <Button size="sm" variant="outline" aria-label={t('Use {name}', { name: s.name })} onClick={() => onApply(s)}><Check /> {t('Use')}</Button>
          </li>
        ))}
      </ul>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <span className="flex items-center gap-3 text-xs text-muted-foreground">
          <input ref={file} type="file" accept=".json,application/json" aria-label={t('Open a setup file')} className="hidden" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = '' }} />
          <Button type="button" variant="outline" size="sm" onClick={() => file.current!.click()} disabled={setups.length >= MOST_SETUPS}><FolderOpen /> {t('Open a file')}</Button>
          {pager.pages < 2 && t('Save a setup as a file to use it on another computer.')}
        </span>
        <PagerNav {...pager} />
      </div>
    </>
  )
}
