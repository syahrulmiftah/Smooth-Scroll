// Fetches the headless Chrome this app records with, if it isn't here yet.
import { existsSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const base = '.chrome/chrome-headless-shell'
if (!existsSync(base) || !readdirSync(base).some((d) => d.startsWith('win64-'))) {
  console.log('Downloading headless Chrome from Google (one time)…')
  const r = spawnSync('npx -y @puppeteer/browsers@3.3.3 install chrome-headless-shell@159.0.8154.112 --path .chrome', { stdio: 'inherit', shell: true })
  if (r.status) process.exit(r.status)
}
