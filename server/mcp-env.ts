// Has to be the first import of mcp.ts: the other files read these while loading.
import { readdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// The installed app keeps Chrome and ffmpeg here.
if (process.versions.electron) process.env.SCROLL_DATA ??= path.join(process.env.APPDATA ?? os.homedir(), 'Website Scroll Video')

const PREFIX = 'website-scroll-video-ai-'
export const tmp = path.join(os.tmpdir(), PREFIX + process.pid)
process.env.SCROLL_TMP = tmp

// Left behind by a connection that was cut off.
for (const d of readdirSync(os.tmpdir())) {
  if (!d.startsWith(PREFIX)) continue
  try {
    process.kill(Number(d.slice(PREFIX.length)), 0)
  } catch {
    rmSync(path.join(os.tmpdir(), d), { recursive: true, force: true })
  }
}

// Everything written to stdout has to be a message for the AI app.
console.log = console.error
