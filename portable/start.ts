// The double-click version starts here. It fetches Chrome and ffmpeg the first
// time, starts the app on a free port and opens it in the browser.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { ROOT } from '../server/chrome'
import { FFMPEG } from '../server/encode'

const CHROME = '159.0.8154.112'
const TOOLS = [
  {
    name: 'Chrome (from Google)',
    url: `https://storage.googleapis.com/chrome-for-testing-public/${CHROME}/win64/chrome-headless-shell-win64.zip`,
    sha256: '7ad3b156ffc0c19e6cb6ecb2767c00b4d97496425d1792688e1a98bed58e8ccd',
    target: path.join(ROOT, `.chrome/chrome-headless-shell/win64-${CHROME}`),
    async unpack(file: string, to: string) {
      mkdirSync(to, { recursive: true })
      const tar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
      const r = spawnSync(tar, ['-xf', file, '-C', to], { windowsHide: true, encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`Couldn’t unpack Chrome. ${r.error?.message ?? r.stderr}`)
    },
  },
  {
    name: 'ffmpeg (from GitHub)',
    url: 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-win32-x64.gz',
    sha256: '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77',
    target: FFMPEG,
    unpack: (file: string, to: string) => pipeline(createReadStream(file), createGunzip(), createWriteStream(to)),
  },
]

async function download(url: string, file: string, name: string, sha256: string) {
  const stop = new AbortController()
  let stalled = setTimeout(() => stop.abort(), 30000)
  try {
    const res = await fetch(url, { signal: stop.signal })
    if (!res.ok || !res.body) throw new Error(`The server answered ${res.status}.`)
    const total = Number(res.headers.get('content-length')) || 0
    const hash = createHash('sha256')
    let got = 0
    let shown = -1
    const watch = new Transform({
      transform(chunk, _enc, next) {
        clearTimeout(stalled)
        stalled = setTimeout(() => stop.abort(), 30000)
        hash.update(chunk)
        got += chunk.length
        const pct = total ? Math.floor((got / total) * 100) : 0
        if (pct !== shown) process.stdout.write(`\r  ${name}: ${(shown = pct)}% of ${Math.round(total / 1e6)} MB   `)
        next(null, chunk)
      },
    })
    await pipeline(Readable.fromWeb(res.body as never), watch, createWriteStream(file), { signal: stop.signal })
    if (hash.digest('hex') !== sha256) throw new Error('The downloaded file is not the expected one, so it was not used.')
  } finally {
    clearTimeout(stalled)
    process.stdout.write('\n')
  }
}

async function getTools() {
  const missing = TOOLS.filter((t) => !existsSync(t.target))
  if (!missing.length) return
  console.log('  First start: downloading two tools (about 160 MB). This happens only once.\n')
  const tmp = path.join(ROOT, '.download')
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  for (const t of missing) {
    const file = path.join(tmp, 'file')
    const ready = path.join(tmp, 'ready')
    for (let tries = 1; ; tries++) {
      try {
        await download(t.url, file, t.name, t.sha256)
        break
      } catch (e) {
        if (tries === 3) throw new Error(`Couldn’t download ${t.name}. Check your internet connection and start again.\n  (${(e as Error).message})`)
        console.log('  That didn’t work. Trying again…')
        await new Promise((r) => setTimeout(r, 2000))
      }
    }
    // Moved into place only when complete, so a half-finished start can't leave a broken tool.
    await t.unpack(file, ready)
    mkdirSync(path.dirname(t.target), { recursive: true })
    renameSync(ready, t.target)
  }
  rmSync(tmp, { recursive: true, force: true })
  console.log()
}

const isFree = (port: number) => new Promise<boolean>((ok) => {
  const s = net.createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true)))
  s.listen(port, '127.0.0.1')
})
const isThisApp = async (port: number) => {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) })
    return (await res.text()).includes('<title>Website Scroll Video</title>')
  } catch { return false }
}
const show = (port: number) => {
  if (process.env.NO_OPEN) return
  spawn('explorer.exe', [`http://127.0.0.1:${port}`], { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}

async function main() {
  console.log('\n  Website Scroll Video\n')
  const first = Number(process.env.PORT) || 4317
  let port = first
  while (!(await isFree(port))) {
    if (await isThisApp(port)) {
      console.log(`  It is already running. Opening http://127.0.0.1:${port}`)
      show(port)
      await new Promise((r) => setTimeout(r, 2500))
      process.exit(0)
    }
    if (++port > first + 20) throw new Error('No free port was found.')
  }
  await getTools()
  process.env.PORT = String(port)
  await import('../server/index')
  for (let i = 0; i < 50 && !(await isThisApp(port)); i++) await new Promise((r) => setTimeout(r, 100))
  console.log('  Keep this window open while you use the app. Close it to stop.\n')
  show(port)
}

main().catch((e: NodeJS.ErrnoException) => {
  const blocked = e.code === 'EPERM' || e.code === 'EACCES'
  console.error(`\n  ${blocked ? 'Windows didn’t allow writing to this folder. Move the app to another folder, such as Downloads, and start again.\n  (' + e.message + ')' : e.message}\n`)
  process.exit(1)
})
