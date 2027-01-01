// Where videos are saved. The window, the recorder and the AI connection each run
// in a process of their own, so the choice is kept in a file that all of them read.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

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
let usual = ''

interface Choice { folder?: string; /** Chosen before. What was saved there can still be opened. */ earlier: string[] }
const file = () => process.env.SCROLL_DATA && path.join(process.env.SCROLL_DATA, 'save-folder.json')
function choice(): Choice {
  try {
    const { folder, earlier } = JSON.parse(readFileSync(file() || '', 'utf8'))
    return { folder: typeof folder === 'string' && path.isAbsolute(folder) ? folder : undefined, earlier: Array.isArray(earlier) ? earlier.map(String) : [] }
  } catch {
    // Nothing was chosen yet.
    return { earlier: [] }
  }
}

/** Where new videos go. */
export const saveFolder = () => process.env.SCROLL_SAVE || choice().folder || (usual ||= path.join(videos(), 'Website Scroll Videos'))

/** Throws if nothing can be saved there: a drive that isn't connected, or a protected folder. */
export function tryFolder(folder: string) {
  mkdirSync(folder, { recursive: true })
  rmdirSync(mkdtempSync(path.join(folder, '.check-')))
}

/** From here on videos go to this folder. The ones that were made stay where they are. */
export function chooseFolder(folder: string) {
  tryFolder(folder)
  const to = file()
  const before = saveFolder()
  if (!to || path.relative(before, folder) === '') return
  const next: Choice = { folder, earlier: [...new Set([before, ...choice().earlier])].filter((f) => f !== folder) }
  writeFileSync(`${to}.new`, JSON.stringify(next))
  renameSync(`${to}.new`, to)
}

/** Is this one of the folders with videos, or inside one? */
export const isSaved = (what: string) => [saveFolder(), ...choice().earlier].some((f) => {
  const inside = path.relative(f, what)
  return !path.isAbsolute(inside) && inside.split(path.sep)[0] !== '..'
})
