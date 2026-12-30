import { execFileSync } from 'node:child_process'
import { constants, copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { shapeOf, type Settings } from '../shared/timeline'
import { PageError } from './chrome'

/** The Videos folder can be moved to another drive or into OneDrive. Windows knows where it is. */
function videos() {
  try {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders'
    const out = execFileSync('reg', ['query', key, '/v', 'My Video'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    const found = /REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(out)?.[1].replace(/%([^%]+)%/g, (all, name: string) => process.env[name] ?? all)
    if (found && existsSync(found)) return found
  } catch {
    // Then it's in the usual place.
  }
  return path.join(os.homedir(), 'Videos')
}

let folder = ''
/** Where finished videos go. The desktop app passes its own folder on. */
export const saveFolder = () => (folder ||= process.env.SCROLL_SAVE || path.join(videos(), 'Website Scroll Videos'))

export function videoName(url: string, s: Settings, withPath = false) {
  const { width, height } = shapeOf(s)
  const u = new URL(url)
  // Pages of the same site need names of their own.
  let where = ''
  if (withPath) {
    try { where = decodeURIComponent(u.pathname) } catch { where = u.pathname }
    where = where.replace(/\.\w{2,5}$/, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  }
  const kind = (s.format === 'custom' ? `${width}x${height}` : s.format) + (s.screen === 1440 ? '' : `-screen${s.screen}`)
  return `${u.hostname.replace(/^www\./, '')}${where && `-${where}`}-scroll-${kind}-${s.fps}fps.mp4`
}

/** Copies a finished video into the folder, as "name (2).mp4" if the name is taken. */
export function keep(file: string, name: string) {
  const to = saveFolder()
  const { name: base, ext } = path.parse(name)
  try {
    mkdirSync(to, { recursive: true })
    for (let i = 1; ; i++) {
      const target = path.join(to, i === 1 ? name : `${base} (${i})${ext}`)
      try {
        copyFileSync(file, target, constants.COPYFILE_EXCL)
        rmSync(file, { force: true })
        return target
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') {
          throw e
        }
      }
    }
  } catch {
    throw new PageError(`The video couldn’t be saved in ${to}. Is the disk full, or the folder protected?`)
  }
}
