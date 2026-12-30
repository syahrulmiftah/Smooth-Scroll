import { useEffect, useState } from 'react'
import { Bot, Check, Copy } from 'lucide-react'
import { api } from '@/lib/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

type Connection = Awaited<ReturnType<typeof api.ai>>
const NAME = 'website-scroll-video'
/** For PowerShell: single quotes, so nothing inside is changed. */
const quote = (s: string) => `'${s.replaceAll("'", "''")}'`

export const forClaudeCode = (c: Connection) =>
  ['claude mcp add', ...Object.entries(c.env).map(([k, v]) => `--env ${k}=${v}`), '--scope user', NAME, ...[c.command, ...c.args].map(quote)].join(' ')
export const forOthers = (c: Connection) => JSON.stringify({ mcpServers: { [NAME]: c } }, null, 2)

const forChat = (c: Connection) =>
  `Please connect this MCP server for me, so that I can use it in every project. It’s an app on this computer that records websites as videos.\n\n${forOthers(c)}`

function Copyable({ label, help, text }: { label: string; help: string; text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])
  return (
    <section className="min-w-0 space-y-2">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">{label}</h3>
          <p className="text-xs text-balance text-muted-foreground">{help}</p>
        </div>
        <Button size="sm" variant="outline" aria-label={`Copy for ${label}`} onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}>{copied ? <><Check /> Copied</> : <><Copy /> Copy</>}</Button>
      </div>
      <pre className="max-h-28 overflow-auto rounded-md border bg-muted p-3 text-xs break-all whitespace-pre-wrap">{text}</pre>
    </section>
  )
}

export function AiButton() {
  const [c, setC] = useState<Connection | null>(null)
  return (
    <Dialog onOpenChange={(open) => { if (open && !c) api.ai().then(setC, () => {}) }}>
      <DialogTrigger asChild><Button variant="outline"><Bot /> Use with an AI</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Let an AI make the videos</DialogTitle>
          <DialogDescription>
            Connect an AI app that supports MCP, such as Claude. Then ask for something like “Record example.com and example.com/pricing for phone and computer, pausing on each section.”
          </DialogDescription>
        </DialogHeader>
        {c && (
          <div className="min-w-0 space-y-5">
            <Copyable label="Claude’s Code tab" help="Paste this as a message. Claude does the rest, and you can use it from your next session." text={forChat(c)} />
            <Copyable label="Claude Code in a terminal" help="Run this once in PowerShell." text={forClaudeCode(c)} />
            <Copyable label="Other AI apps" help="Add this to the app’s MCP settings, then restart that app." text={forOthers(c)} />
          </div>
        )}
        <p className="text-xs text-muted-foreground">This app has no AI of its own. Your AI app only sends it links and settings, and the recording happens on this computer. The videos go to the same folder.</p>
      </DialogContent>
    </Dialog>
  )
}
