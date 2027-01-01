import { useState } from 'react'
import { CircleAlert, ListPlus } from 'lucide-react'
import { MAX_QUEUE, settingsFor, splitLinks, type QueueState } from '../../shared/queue'
import { PagesDialog } from './pages-dialog'
import { DEFAULTS, showsAll, type Settings } from '../../shared/timeline'
import { Heading, Help } from './field'
import { SettingsPanel } from './settings-panel'
import { MakePanel } from './shots-panel'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/client'
import { t } from '@/lib/i18n'
import { lastUrl, shotSpeed, speed, type ListPrefs } from '@/lib/storage'
import { about } from '@/lib/utils-format'

/** Nobody has looked at these pages yet, so their videos are counted as this long. */
const TYPICAL = 30
/** Seconds to open and measure a page first. */
export const MEASURING = 12
export const expected = (s: Settings, duration?: number) => s.output !== 'video' ? shotSpeed.estimate(s)
  : speed.estimate(s, duration ?? (showsAll(s) ? TYPICAL : s.maxClip + 2 * s.still) + (s.loop ? s.loopTime : 0)) + (duration ? 0 : MEASURING)

/** Many links at once, all with the same settings. */
export function LinksScreen({ settings, setSettings, set, prefs, setPrefs, onQueued }: {
  settings: Settings
  setSettings: (s: Settings) => void
  set: (p: Partial<Settings>) => void
  prefs: ListPrefs
  setPrefs: (change: (old: ListPrefs) => ListPrefs) => void
  onQueued: (q: QueueState, message: string) => void
}) {
  const [adding, setAdding] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const change = (p: Partial<typeof prefs>) => { setProblem(null); setPrefs((old) => ({ ...old, ...p })) }
  const links = splitLinks(prefs.links)
  const video = settings.output === 'video'
  const sizes = settings.shotSizes.length
  const total = video || sizes ? links.length * prefs.screens.length : 0
  const time = links.length * prefs.screens.reduce((sum, w) => sum + expected(settingsFor(settings, w, prefs.fit)), 0)

  const add = async () => {
    setAdding(true)
    setProblem(null)
    try {
      const q = await api.queue.links({ ...prefs, settings })
      onQueued(q, video ? t(total === 1 ? '{n} video added to the queue' : '{n} videos added to the queue', { n: total }) : t('Added to the queue'))
      setPrefs((p) => ({ ...p, links: '' }))
    } catch (e) {
      setProblem((e as Error).message)
    } finally {
      setAdding(false)
    }
  }

  return (
    <main className="grid min-h-0 flex-1 grid-cols-[14.5rem_minmax(0,1fr)_19rem] gap-3">
      <MakePanel s={settings} set={set} />
      <section aria-label={t('Website links')} className="flex min-h-0 min-w-0 flex-col gap-2 rounded-xl border bg-card p-3">
        <div className="flex items-center gap-3">
          <Heading>{t('Website links')}</Heading>
          {!!links.length && <span className="text-sm text-muted-foreground tabular-nums">{t(links.length === 1 ? '{n} link' : '{n} links', { n: links.length })}</span>}
          <span className="ml-auto"><PagesDialog first={links[0] ?? lastUrl.get()} onAdd={(urls) => change({ links: splitLinks([prefs.links, ...urls].join('\n')).join('\n') })} /></span>
        </div>
        <Textarea
          aria-label={t('Website links')} value={prefs.links} onChange={(e) => change({ links: e.target.value })} spellCheck={false}
          placeholder={'example.com\nexample.com/pricing\nanother-site.com'} className="min-h-0 flex-1 resize-none font-mono text-sm field-sizing-fixed"
        />
        {problem ? <p role="alert" className="flex gap-2 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" /> {problem}</p>
          : <Help>{video ? t('One per line. You can paste a column from a spreadsheet. Every link is recorded once for each screen.') : t('One per line. You can paste a column from a spreadsheet. Every link is photographed in each size, once for each screen.')}</Help>}
      </section>
      <SettingsPanel s={settings} set={set} many={{ prefs, set: change }} onReset={() => setSettings(DEFAULTS)}>
        <p className="text-xs leading-4.5 text-muted-foreground tabular-nums">
          {total > MAX_QUEUE ? t('{n} at a time is the most.', { n: MAX_QUEUE })
            : total ? <>{t(links.length === 1 ? '{n} link' : '{n} links', { n: links.length })} × {t(prefs.screens.length === 1 ? '{n} screen' : '{n} screens', { n: prefs.screens.length })}{!video && <> × {t(sizes === 1 ? '{n} size' : '{n} sizes', { n: sizes })}</>}<br />{t('Takes {time} to make', { time: about(time) })}</>
              : !links.length ? video ? t('Paste links to make a video of each.') : t('Paste links to take pictures of each.')
                : prefs.screens.length ? t('Choose at least one size for the pictures.') : t('Choose at least one screen.')}
        </p>
        <Button size="lg" className="w-full" onClick={add} disabled={adding || !total || total > MAX_QUEUE}>
          <ListPlus /> {total && !video ? t(total === 1 ? 'Add {n} page to the queue' : 'Add {n} pages to the queue', { n: total }) : total ? t(total === 1 ? 'Add {n} video to the queue' : 'Add {n} videos to the queue', { n: total }) : t('Add to the queue')}
        </Button>
      </SettingsPanel>
    </main>
  )
}
