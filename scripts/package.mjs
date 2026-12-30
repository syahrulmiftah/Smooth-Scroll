// Builds release/Website-Scroll-Video-Windows.zip: the app and Node.js, ready to double-click.
import { createHash } from 'node:crypto'
import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { build as bundle } from 'esbuild'
import { build as buildUi } from 'vite'

const NAME = 'Website Scroll Video'
const out = path.resolve('release')
const app = path.join(out, NAME, 'app')
rmSync(out, { recursive: true, force: true })
mkdirSync(path.join(app, 'server'), { recursive: true })

await buildUi({ logLevel: 'warn' })
cpSync('dist', path.join(app, 'dist'), { recursive: true })
await bundle({
  entryPoints: ['portable/start.ts'],
  outfile: path.join(app, 'server/start.mjs'),
  bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning',
  alias: { 'ffmpeg-static': './portable/ffmpeg-path.ts' },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
})
cpSync('server/inpage', path.join(app, 'server/inpage'), { recursive: true })

// Node.js: this computer's copy, but only if it is exactly the official one.
const get = async (url) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url} answered ${r.status}`)
  return r.text()
}
const sums = await get(`https://nodejs.org/dist/${process.version}/SHASUMS256.txt`)
const official = sums.split('\n').find((l) => l.endsWith(' win-x64/node.exe'))?.split(' ')[0]
if (createHash('sha256').update(readFileSync(process.execPath)).digest('hex') !== official) {
  throw new Error('This computer’s node.exe is not the official 64-bit Windows one.')
}
copyFileSync(process.execPath, path.join(app, 'node.exe'))

// Licences of everything that may be inside the two bundles.
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
let text = `Node.js ${process.version}\n\n${await get(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`)}\n`
for (const [dir, p] of Object.entries(lock)) {
  if (!dir || p.dev || !existsSync(dir) || dir.endsWith('/ffmpeg-static')) continue
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f) && statSync(path.join(dir, f)).isFile())
  text += `\n${'='.repeat(78)}\n${dir.split('node_modules/').at(-1)} ${p.version} (${p.license ?? 'see below'})\n\n`
  text += files.map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n')
}
writeFileSync(path.join(app, 'THIRD-PARTY-LICENSES.txt'), text)
copyFileSync('LICENSE', path.join(app, 'LICENSE.txt'))
for (const f of ['Start.bat', 'Read me.txt']) {
  writeFileSync(path.join(out, NAME, f), readFileSync(path.join('portable', f), 'utf8').replace(/\r?\n/g, '\r\n'))
}

const zip = path.join(out, 'Website-Scroll-Video-Windows.zip')
execFileSync(path.join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-cf', zip, '-C', out, NAME])
console.log(`${path.relative('.', zip)}: ${(statSync(zip).size / 1e6).toFixed(0)} MB`)
