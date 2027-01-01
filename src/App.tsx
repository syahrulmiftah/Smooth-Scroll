import { useCallback, useEffect, useRef, useState } from 'react'
import { Clapperboard, List, MonitorPlay } from 'lucide-react'
import { toast } from 'sonner'
import type { QueueState } from '../shared/queue'
import type { Settings } from '../shared/timeline'
import { AiButton } from '@/components/ai-dialog'
import { Editor, type EditorHandle } from '@/components/editor'
import { LinksScreen } from '@/components/links-screen'
import { SetupsButton } from '@/components/setups-dialog'
import { SleepDialog } from '@/components/sleep-dialog'
import { QueueScreen, useQueue } from '@/components/queue-screen'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Toaster } from '@/components/ui/sonner'
import { desktop } from '@/lib/desktop'
import { setLang, t, translate, useLang, type Lang } from '@/lib/i18n'
import { useListPrefs, useSettings } from '@/lib/storage'

type Screen = 'one' | 'many' | 'queue'

export default function App() {
  const lang = useLang()
  const [screen, setScreen] = useState<Screen>('one')
  const [settings, setSettings] = useSettings()
  const set = useCallback((p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p })), [setSettings])
  const [prefs, setPrefs] = useListPrefs()
  const editor = useRef<EditorHandle>(null)
  const queue = useQueue()

  const queued = (q: QueueState, message: string) => {
    queue.setState(q)
    toast.success(message, { description: q.running ? t('It is rendered after the others.') : undefined, action: { label: t('Open the queue'), onClick: () => setScreen('queue') }, duration: 3500 })
  }

  // The desktop app shows progress on the taskbar, and says where pictures went.
  useEffect(() => desktop?.busy(queue.progress), [queue.progress])
  useEffect(() => desktop?.onSaved((s) => {
    if (s.error) toast.error(translate(s.error))
    else toast.success(s.file.endsWith('.json') ? t('Setup saved as a file') : t('Picture saved'), { description: s.folder, action: { label: t('Show'), onClick: () => desktop?.show(s.file) } })
  }), [])

  const { now } = queue
  // The message about the queue has done its job once the queue is in sight.
  useEffect(() => { if (screen === 'queue') toast.dismiss() }, [screen])
  return (
    <div className="flex h-dvh flex-col gap-3 p-3 pt-2.5">
      <h1 className="sr-only">Website Scroll Video</h1>
      <header className="flex items-center justify-between gap-3">
        <Tabs value={screen} onValueChange={(v) => setScreen(v as Screen)}>
          <TabsList className="[&>button]:px-3">
            <TabsTrigger value="one"><MonitorPlay /> {t('One website')}</TabsTrigger>
            <TabsTrigger value="many"><List /> {t('Many websites')}</TabsTrigger>
            <TabsTrigger value="queue">
              <Clapperboard /> {t('Queue')}
              {now ? <span className="rounded-full bg-stop px-1.5 text-xs leading-4.5 text-stop-foreground tabular-nums">{Math.floor((queue.progress ?? 0) * 100)}%</span>
                : !!queue.waiting && <span key={queue.waiting} className="animate-in rounded-full bg-stop px-1.5 text-xs leading-4.5 text-stop-foreground tabular-nums zoom-in-50">{queue.waiting}</span>}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-2">
          <SetupsButton
            settings={settings} prefs={prefs}
            onApply={(s) => {
              const before = { settings, screens: prefs.screens, fit: prefs.fit }
              const use = (x: typeof before) => { setSettings(x.settings); setPrefs((p) => ({ ...p, screens: x.screens.length ? x.screens : p.screens, fit: x.fit })) }
              use(s)
              toast.success(t('Now using “{name}”', { name: s.name }), { action: { label: t('Undo'), onClick: () => use(before) } })
            }}
          />
          <AiButton />
          <ToggleGroup type="single" variant="outline" size="sm" spacing={0} value={lang} onValueChange={(v) => v && setLang(v as Lang)} aria-label="Language / Bahasa">
            <ToggleGroupItem value="en" aria-label="English" title="English">EN</ToggleGroupItem>
            <ToggleGroupItem value="id" aria-label="Bahasa Indonesia" title="Bahasa Indonesia">ID</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </header>
      <Editor ref={editor} active={screen === 'one'} settings={settings} setSettings={setSettings} set={set} onQueued={queued} />
      {screen === 'many' && <LinksScreen settings={settings} setSettings={setSettings} set={set} prefs={prefs} setPrefs={setPrefs} onQueued={queued} />}
      {screen === 'queue' && <QueueScreen queue={queue} onMore={() => setScreen('one')} onEdit={(item) => { setScreen('one'); editor.current?.edit(item) }} />}
      {queue.goingToSleep && <SleepDialog onClose={queue.stayAwake} />}
      <Toaster position="bottom-center" />
    </div>
  )
}
