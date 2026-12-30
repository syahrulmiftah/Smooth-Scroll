import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import type { SetupState } from '../shared/api'
import { DATA } from './chrome'
import { FFMPEG } from './encode'

const CHROME = '159.0.8154.112'
interface Tool { name: string; url: string; sha256: string; bytes: number; target: string; unpack: (file: string, to: string) => Promise<void> }
const TOOLS: Tool[] = [
  {
    name: 'Chrome',
    url: `https://storage.googleapis.com/chrome-for-testing-public/${CHROME}/win64/chrome-headless-shell-win64.zip`,
    sha256: '7ad3b156ffc0c19e6cb6ecb2767c00b4d97496425d1792688e1a98bed58e8ccd',
    bytes: 130120919,
    target: path.join(DATA, `.chrome/chrome-headless-shell/win64-${CHROME}`),
    unpack: (file, to) => new Promise((ok, no) => {
      mkdirSync(to, { recursive: true })
      const tar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
      const p = spawn(tar, ['-xf', file, '-C', to], { windowsHide: true, stdio: 'ignore' })
      p.on('error', no)
      p.on('close', (code) => (code === 0 ? ok() : no(new Error('Chrome couldn’t be unpacked. Is the disk full?'))))
    }),
  },
  {
    name: 'ffmpeg',
    url: 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-win32-x64.gz',
    sha256: '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77',
    bytes: 29581307,
    target: FFMPEG,
    unpack: (file, to) => pipeline(createReadStream(file), createGunzip(), createWriteStream(to)),
  },
]

const missing = () => TOOLS.filter((t) => !existsSync(t.target))
export const setup: SetupState = { status: 'ready', progress: 1, bytes: 0, total: 0 }

async function download(t: Tool, file: string, onBytes: (n: number) => void) {
  const stop = new AbortController()
  const stall = () => setTimeout(() => stop.abort(new Error('The download stopped halfway.')), 30000)
  let timer = stall()
  try {
    const res = await fetch(t.url, { signal: stop.signal })
    if (!res.ok || !res.body) throw new Error(`The server answered ${res.status}.`)
    const hash = createHash('sha256')
    let got = 0
    const watch = new Transform({
      transform(chunk, _enc, next) {
        clearTimeout(timer)
        timer = stall()
        hash.update(chunk)
        onBytes((got += chunk.length))
        next(null, chunk)
      },
    })
    await pipeline(Readable.fromWeb(res.body as never), watch, createWriteStream(file), { signal: stop.signal })
    if (hash.digest('hex') !== t.sha256) throw new Error('The downloaded file is not the expected one, so it was not used.')
  } finally {
    clearTimeout(timer)
  }
}

let busy = false
/** Fetches Chrome and ffmpeg if they aren't here yet. Never throws: `setup` says how it went. */
export async function getTools() {
  if (busy) return
  const wanted = missing()
  if (!wanted.length) return void Object.assign(setup, { status: 'ready', progress: 1, error: undefined })
  busy = true
  const total = wanted.reduce((n, t) => n + t.bytes, 0)
  Object.assign(setup, { status: 'downloading', progress: 0, bytes: 0, total, error: undefined })
  const tmp = path.join(DATA, process.env.SCROLL_TMP ? '.download-ai' : '.download')
  let before = 0
  try {
    rmSync(tmp, { recursive: true, force: true })
    mkdirSync(tmp, { recursive: true })
    for (const t of wanted) {
      const file = path.join(tmp, 'file')
      const ready = path.join(tmp, 'ready')
      for (let tries = 1; ; tries++) {
        try {
          setup.status = 'downloading'
          await download(t, file, (n) => { setup.bytes = before + n; setup.progress = setup.bytes / total })
          break
        } catch (e) {
          if (tries === 3) throw new Error(`${t.name} couldn’t be downloaded. Check your internet connection and try again. (${(e as Error).message})`)
          await new Promise((r) => setTimeout(r, 2000))
        }
      }
      before += t.bytes
      setup.status = 'unpacking'
      // Moved into place only when complete, so stopping halfway can't leave a broken tool.
      await t.unpack(file, ready)
      mkdirSync(path.dirname(t.target), { recursive: true })
      // The app and an AI may both have been fetching it.
      if (existsSync(t.target)) rmSync(ready, { recursive: true, force: true })
      else renameSync(ready, t.target)
    }
    Object.assign(setup, { status: 'ready', progress: 1 })
  } catch (e) {
    Object.assign(setup, { status: 'error', error: (e as Error).message })
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    busy = false
  }
}
