import { serve } from '@hono/node-server'
import path from 'node:path'
import { app } from './app'
import { DATA } from './chrome'
import { queue } from './queue'
import { closeAll, startUpkeep } from './sessions'
import { getTools } from './tools'

const port = Number(process.env.PORT) || 4317
const server = serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  startUpkeep()
  queue.open(path.join(DATA, 'queue.json'))
  void getTools()
  console.log(`\n  Website Scroll Video is running at http://127.0.0.1:${port}\n  Press Ctrl+C to stop.\n`)
})
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Is the app already running? Try http://127.0.0.1:${port}` : e)
  process.exit(1)
})
// SIGHUP is what Windows sends when the window is closed.
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => { closeAll(); setTimeout(() => process.exit(0), 1200) })
