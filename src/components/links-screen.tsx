import { useState } from 'react'
import { CircleAlert, ListPlus } from 'lucide-react'
import { MAX_QUEUE, settingsFor, splitLinks, type QueueState } from '../../shared/queue'
import { DEFAULTS, showsAll, type Settings } from '../../shared/timeline'
import { Heading, Help } from './field'
import { MotionPanel } from './motion-panel'
import { SettingsPanel } from './settings-panel'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/client'
import { t } from '@/lib/i18n'
import { speed, useListPrefs } from '@/lib/storage'
import { about } from '@/lib/utils-format'

/** Nobody has looked at these pages yet, so their videos are counted as this long. */
const TYPICAL = 30
/** Seconds to open and measure a page first. */
export const MEASURING = 12
export const expected = (s: Settings, duration?: number) =>
  speed.estimate(s, duration ?? (showsAll(s) ? TYPICAL : s.maxClip + 2 * s.still)) + (duration ? 0 : MEASURING)

/** Many links at once, all with the same settings. */
export function LinksScreen({ settings, setSettings, set, onQueued }: {
  settings: Settings
  setSettings: (s: Settings) => void
  set: (p: Partial<Settings>) => void
  onQueued: (q: QueueState, message: string) => void
}) {
  const [prefs, setPrefs] = useListPrefs()
  const [adding, setAdding] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const change = (p: Partial<typeof prefs>) => { setProblem(null); setPrefs((old) => ({ ...old, ...p })) }
  const links = splitLinks(prefs.links)
  const total = links.length * prefs.screens.length
  const time = links.length * prefs.screens.reduce((sum, w) => sum + expected(settingsFor(settings, w, prefs.fit)), 0)

  const add = async () => {
    setAdding(true)
    setProblem(null)
    try {
      const q = await api.queue.links({ ...prefs, settings })
      onQueued(q, t(total === 1 ? '{n} video added to the queue' : '{n} videos added to the queue', { n: total }))
      setPrefs((p) => ({ ...p, links: '' }))
    } catch (e) {
      setProblem((e as Error).message)
    } finally {
      setAdding(false)
    }
  }

  return (
    <main className="grid min-h-0 flex-1 grid-cols-[14.5rem_minmax(0,1fr)_17.5rem] gap-3">
      <section aria-label={t('Motion')} className="panel rounded-xl border bg-card p-3"><MotionPanel s={settings} set={set} /></section>
      <section aria-label={t('Website links')} className="flex min-h-0 min-w-0 flex-col gap-2 rounded-xl border bg-card p-3">
        <Heading value={links.length ? t(links.length === 1 ? '{n} link' : '{n} links', { n: links.length }) : undefined}>{t('Website links')}</Heading>
        <Textarea
          aria-label={t('Website links')} value={prefs.links} onChange={(e) => change({ links: e.target.value })} spellCheck={false}
          placeholder={'example.com\nexample.com/pricing\nanother-site.com'} className="min-h-0 flex-1 resize-none font-mono text-sm field-sizing-fixed"
        />
        {problem ? <p role="alert" className="flex gap-2 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" /> {problem}</p>
          : <Help>{t('One per line. You can paste a column from a spreadsheet. Every link is recorded once for each screen.')}</Help>}
      </section>
      <SettingsPanel s={settings} set={set} many={{ prefs, set: change }} onReset={() => setSettings(DEFAULTS)}>
        <p className="text-xs leading-4.5 text-muted-foreground tabular-nums">
          {total > MAX_QUEUE ? t('{n} videos at a time is the most.', { n: MAX_QUEUE })
            : total ? <>{t(links.length === 1 ? '{n} link' : '{n} links', { n: links.length })} × {t(prefs.screens.length === 1 ? '{n} screen' : '{n} screens', { n: prefs.screens.length })}<br />{t('Takes {time} to make', { time: about(time) })}</>
              : links.length ? t('Choose at least one screen.') : t('Paste links to make a video of each.')}
        </p>
        <Button size="lg" className="w-full" onClick={add} disabled={adding || !total || total > MAX_QUEUE}>
          <ListPlus /> {total ? t(total === 1 ? 'Add {n} video to the queue' : 'Add {n} videos to the queue', { n: total }) : t('Add to the queue')}
        </Button>
      </SettingsPanel>
    </main>
  )
}
