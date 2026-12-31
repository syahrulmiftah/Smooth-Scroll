import { useEffect, useState } from 'react'
import { Bot, Check, Copy } from 'lucide-react'
import { api } from '@/lib/client'
import { t } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

type Connection = Awaited<ReturnType<typeof api.ai>>
const NAME = 'website-scroll-video'
/** For PowerShell: single quotes, so nothing inside is changed. */
const quote = (s: string) => `'${s.replaceAll("'", "''")}'`

export const forClaudeCode = (c: Connection) =>
  ['claude mcp add', ...Object.entries(c.env).map(([k, v]) => `--env ${k}=${v}`), '--scope user', NAME, ...[c.command, ...c.args].map(quote)].join(' ')
export const forOthers = (c: Connection) => JSON.stringify({ mcpServers: { [NAME]: c } }, null, 2)

const forChat = (c: Connection) =>
  `${t('Please connect this MCP server for me, so that I can use it in every project. It’s an app on this computer that records websites as videos.')}\n\n${forOthers(c)}`

function Copyable({ help, text }: { help: string; text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-balance text-muted-foreground">{help}</p>
        <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}>{copied ? <><Check /> {t('Copied')}</> : <><Copy /> {t('Copy')}</>}</Button>
      </div>
      <pre className="panel h-56 rounded-md border bg-muted p-3 text-[11px] leading-4 break-all whitespace-pre-wrap">{text}</pre>
    </div>
  )
}

export function AiButton() {
  const [c, setC] = useState<Connection | null>(null)
  return (
    <Dialog onOpenChange={(open) => { if (open && !c) api.ai().then(setC, () => {}) }}>
      <DialogTrigger asChild><Button variant="ghost" size="sm"><Bot /> {t('Use with an AI')}</Button></DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('Let an AI make the videos')}</DialogTitle>
          <DialogDescription>
            {t('Connect an AI app that supports MCP, such as Claude. Then ask for something like “Record example.com and example.com/pricing for phone and computer, pausing on each section.”')}
          </DialogDescription>
        </DialogHeader>
        {c && (
          <Tabs defaultValue="chat" className="min-w-0 gap-3">
            <TabsList className="w-full">
              <TabsTrigger value="chat">{t('Claude’s Code tab')}</TabsTrigger>
              <TabsTrigger value="terminal">Claude Code</TabsTrigger>
              <TabsTrigger value="others">{t('Other AI apps')}</TabsTrigger>
            </TabsList>
            <TabsContent value="chat"><Copyable help={t('Paste this as a message. Claude does the rest, and you can use it from your next session.')} text={forChat(c)} /></TabsContent>
            <TabsContent value="terminal"><Copyable help={t('Run this once in PowerShell.')} text={forClaudeCode(c)} /></TabsContent>
            <TabsContent value="others"><Copyable help={t('Add this to the app’s MCP settings, then restart that app.')} text={forOthers(c)} /></TabsContent>
          </Tabs>
        )}
        <p className="text-xs text-muted-foreground">{t('This app has no AI of its own. Your AI app only sends it links and settings, and the recording happens on this computer. The videos go to the same folder.')}</p>
      </DialogContent>
    </Dialog>
  )
}
