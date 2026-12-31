// Puts the desktop app together in desktop-build/. With --installer, also makes release/Website-Scroll-Video-Setup.exe.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { build as bundle } from 'esbuild'
import { build as buildUi } from 'vite'

const out = 'desktop-build'
rmSync(out, { recursive: true, force: true })
mkdirSync(`${out}/server`, { recursive: true })
const { version, description, license } = JSON.parse(readFileSync('package.json', 'utf8'))

await buildUi({ logLevel: 'warn' })
cpSync('dist', `${out}/dist`, { recursive: true })
await bundle({ entryPoints: ['desktop/main.ts'], outfile: `${out}/main.cjs`, bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'], logLevel: 'warning' })
await bundle({
  // server.mjs is the recorder of the app, mcp.mjs the one an AI starts.
  entryPoints: { server: 'desktop/server.ts', mcp: 'server/mcp.ts' }, outdir: `${out}/server`, outExtension: { '.js': '.mjs' }, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning',
  alias: { 'ffmpeg-static': './desktop/no-ffmpeg.ts' },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
})
cpSync('server/inpage', `${out}/server/inpage`, { recursive: true })
for (const f of ['preload.cjs', 'icon.png']) copyFileSync(`desktop/${f}`, `${out}/${f}`)

// Licences of everything that may be inside the bundles.
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
let text = `Website Scroll Video\n\n${readFileSync('LICENSE', 'utf8')}`
for (const [dir, p] of Object.entries(lock)) {
  if (!dir || p.dev || !existsSync(dir) || dir.endsWith('/ffmpeg-static')) continue
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f) && statSync(path.join(dir, f)).isFile())
  text += `\n${'='.repeat(78)}\n${dir.split('node_modules/').at(-1)} ${p.version} (${p.license ?? 'see below'})\n\n${files.map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n')}`
}
writeFileSync(`${out}/LICENSES.txt`, text)
writeFileSync(`${out}/package.json`, JSON.stringify({ name: 'website-scroll-video', productName: 'Website Scroll Video', version, description, license, author: 'syahrulmiftah', main: 'main.cjs' }, null, 2))

if (process.argv.includes('--installer')) {
  const { build } = await import('electron-builder')
  const electronVersion = JSON.parse(readFileSync('node_modules/electron/package.json', 'utf8')).version
  await build({
    config: {
      appId: 'com.syahrulmiftah.websitescrollvideo', productName: 'Website Scroll Video', electronVersion, npmRebuild: false,
      directories: { app: out, output: 'release' }, files: ['**/*', '!**/node_modules/**'], extraResources: [{ from: `${out}/LICENSES.txt`, to: 'LICENSES.txt' }],
      electronLanguages: ['en-US'], publish: null,
      win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'desktop/icon.png' },
      nsis: {
        oneClick: true, packElevateHelper: false, perMachine: false, createDesktopShortcut: 'always', createStartMenuShortcut: true, runAfterFinish: true,
        deleteAppDataOnUninstall: true, artifactName: 'Website-Scroll-Video-Setup.${ext}',
        include: 'desktop/installer.nsh',
      },
    },
  })
}
