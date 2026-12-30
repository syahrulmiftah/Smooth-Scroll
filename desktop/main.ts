// The desktop app: one window around the interface, with the recorder in a
// hidden process of its own so the window never stutters.
import {
  BrowserWindow, Menu, Notification, app, dialog, ipcMain, nativeTheme, session, shell, utilityProcess, type UtilityProcess,
} from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'

const TITLE = 'Website Scroll Video'
const folder = process.env.SCROLL_SAVE || path.join(app.getPath('videos'), 'Website Scroll Videos')
if (process.env.SCROLL_PROFILE) app.setPath('userData', process.env.SCROLL_PROFILE)

let win: BrowserWindow | null = null
let server: UtilityProcess | null = null
let origin = ''
let recording = false
let leaving = false
let asking = false

const isFree = (port: number) => new Promise<boolean>((ok) => {
  const s = net.createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true)))
  s.listen(port, '127.0.0.1')
})

async function startServer() {
  // The same port every time, because settings are remembered per address.
  let port = Number(process.env.PORT) || 43170
  while (!(await isFree(port))) port++
  origin = `http://127.0.0.1:${port}`
  server = utilityProcess.fork(path.join(__dirname, 'server/server.mjs'), [], {
    env: { ...process.env, PORT: String(port), SCROLL_DATA: app.getPath('userData'), SCROLL_SAVE: folder, SCROLL_EXE: process.execPath }, serviceName: TITLE, stdio: 'inherit',
  })
  server.on('exit', () => {
    server = null
    if (leaving) return void app.exit()
    dialog.showErrorBox(TITLE, 'The recorder stopped unexpectedly. Please open the app again.')
    app.exit(1)
  })
  for (const end = Date.now() + 30000; Date.now() < end;) {
    if (await fetch(`${origin}/api/setup`).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 80))
  }
  throw new Error('The recorder didn’t start.')
}

/** "name.mp4", or "name (2).mp4" if that is taken. */
function unusedName(name: string) {
  const { name: base, ext } = path.parse(path.basename(name))
  let out = base + ext
  for (let i = 2; existsSync(path.join(folder, out)); i++) out = `${base} (${i})${ext}`
  return out
}

/** Only when the user is doing something else. */
function notify(title: string, body: string) {
  if (!win || win.isFocused()) return
  win.flashFrame(true)
  const n = new Notification({ title, body })
  n.on('click', () => { win?.show(); win?.focus() })
  n.show()
}

function saveDownloads() {
  session.defaultSession.on('will-download', (_e, item) => {
    const tell = (name: string, error?: string) => win?.webContents.send('saved', { name, folder, error })
    let name: string
    try {
      mkdirSync(folder, { recursive: true })
      name = unusedName(item.getFilename())
      item.setSavePath(path.join(folder, name))
    } catch {
      // Windows can protect the Videos folder. Then the usual "Save as" window appears.
      return void item.once('done', (_e2, state) => {
        if (state === 'completed') tell(path.basename(item.getSavePath()))
      })
    }
    item.once('done', (_e2, state) => {
      if (state !== 'completed') return tell(name, `The file couldn’t be saved in ${folder}. Is the disk full?`)
      tell(name)
      if (name.endsWith('.mp4')) notify('Your video is ready', name)
    })
  })
}

/** Only files the app saved itself can be opened from the page. */
const mine = (name: unknown) => {
  const file = path.join(folder, path.basename(String(name)))
  return /\.(mp4|png)$/.test(file) && existsSync(file) ? file : null
}

function openWindow() {
  win = new BrowserWindow({
    title: TITLE, width: 1400, height: 960, minWidth: 760, minHeight: 560, show: false, autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff', icon: path.join(__dirname, 'icon.png'),
    // Progress has to keep coming while the window is minimised.
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  })
  win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => { if (!e.url.startsWith(origin + '/')) e.preventDefault() })
  win.webContents.on('context-menu', (_e, p) => {
    if (p.isEditable) Menu.buildFromTemplate([{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' }]).popup()
  })
  win.on('focus', () => win?.flashFrame(false))
  win.on('close', (e) => {
    if (!recording || leaving) return
    // Asked without blocking, so the video carries on (and is saved) meanwhile.
    e.preventDefault()
    if (asking) return
    asking = true
    void dialog.showMessageBox(win!, {
      type: 'question', title: TITLE, message: 'A video is still being made.', detail: 'If you close the app now, unfinished videos are lost.',
      buttons: ['Keep recording', 'Close anyway'], defaultId: 0, cancelId: 0, noLink: true,
    }).then(({ response }) => {
      asking = false
      if (response === 1) win?.destroy()
    })
  })
  win.on('closed', () => { win = null })
  void win.loadURL(origin)
}

if (!app.requestSingleInstanceLock()) app.exit()
else {
  app.setAppUserModelId('com.syahrulmiftah.websitescrollvideo')
  Menu.setApplicationMenu(null)
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  ipcMain.on('busy', (_e, progress: unknown) => {
    recording = typeof progress === 'number'
    win?.setProgressBar(typeof progress === 'number' ? Math.min(1, Math.max(0.01, progress)) : -1)
  })
  ipcMain.on('open', (_e, name) => { const f = mine(name); if (f) void shell.openPath(f) })
  ipcMain.on('folder', () => { if (existsSync(folder)) void shell.openPath(folder) })
  ipcMain.on('notify', (_e, title, text) => notify(String(title).slice(0, 100), String(text).slice(0, 200)))
  ipcMain.on('show', (_e, name) => { const f = mine(name); if (f) shell.showItemInFolder(f) })
  app.on('window-all-closed', () => app.quit())
  // The recorder closes its hidden browsers first. If that takes too long, it is stopped.
  app.on('before-quit', (e) => {
    if (!server) return
    e.preventDefault()
    if (leaving) return
    leaving = true
    server.postMessage('quit')
    setTimeout(() => server?.kill(), 5000)
  })
  app.whenReady().then(async () => {
    saveDownloads()
    await startServer()
    openWindow()
  }).catch((e: Error) => {
    dialog.showErrorBox(TITLE, e.message)
    leaving = true
    app.exit(1)
  })
}
