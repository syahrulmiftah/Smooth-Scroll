// The desktop app: one window around the interface, with the recorder in a
// hidden process of its own so the window never stutters.
import {
  BrowserWindow, Menu, Notification, app, dialog, ipcMain, nativeTheme, powerSaveBlocker, session, shell, utilityProcess, type UtilityProcess,
} from 'electron'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { chooseFolder, isSaved, saveFolder } from '../server/folder'

const TITLE = 'Website Scroll Video'
if (process.env.SCROLL_PROFILE) app.setPath('userData', process.env.SCROLL_PROFILE)
process.env.SCROLL_DATA = app.getPath('userData')

// Until the page says which language was chosen, it's the one of Windows.
let indonesian = false
const say = (en: string, id: string) => (indonesian ? id : en)

let win: BrowserWindow | null = null
let server: UtilityProcess | null = null
let origin = ''
let recording = false
/** Keeps the computer awake while videos are made. */
let awake: number | null = null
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
    env: { ...process.env, PORT: String(port), SCROLL_EXE: process.execPath }, serviceName: TITLE, stdio: 'inherit',
  })
  server.on('exit', () => {
    server = null
    if (leaving) return void app.exit()
    dialog.showErrorBox(TITLE, say('The recorder stopped unexpectedly. Please open the app again.', 'Perekam berhenti tiba-tiba. Silakan buka lagi aplikasinya.'))
    app.exit(1)
  })
  for (const end = Date.now() + 30000; Date.now() < end;) {
    if (await fetch(`${origin}/api/setup`).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 80))
  }
  throw new Error(say('The recorder didn’t start.', 'Perekam tidak bisa dimulai.'))
}

/** "name.png", or "name (2).png" if that is taken. */
function unusedName(folder: string, name: string) {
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

/** Some computers can't sleep. Those hibernate, which keeps everything open just as well. */
const SLEEP = `
$p = Add-Type -PassThru -Namespace Scroll -Name Power -MemberDefinition '
  [DllImport("powrprof.dll")] [return: MarshalAs(UnmanagedType.U1)] public static extern bool IsPwrSuspendAllowed();
  [DllImport("powrprof.dll")] [return: MarshalAs(UnmanagedType.U1)] public static extern bool IsPwrHibernateAllowed();
  [DllImport("powrprof.dll")] [return: MarshalAs(UnmanagedType.U1)] public static extern bool SetSuspendState([MarshalAs(UnmanagedType.U1)] bool hibernate, [MarshalAs(UnmanagedType.U1)] bool force, [MarshalAs(UnmanagedType.U1)] bool noWake);'
$how = if ($p::IsPwrSuspendAllowed()) { 'sleep' } elseif ($p::IsPwrHibernateAllowed()) { 'hibernate' } else { 'none' }
Write-Output $how
if ($how -eq 'none') { exit 1 }
if (-not $env:SCROLL_PROFILE -and -not $p::SetSuspendState($how -eq 'hibernate', $false, $false)) { exit 1 }`
// A test run has a profile of its own. That one only looks at what would happen.
const sleep = () => new Promise<boolean>((ok) => {
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SLEEP, 'utf16le').toString('base64')], { windowsHide: true }, (e, out) => {
    console.log('sleep:', out.trim() || e?.message)
    ok(!e)
  })
})

function saveDownloads() {
  session.defaultSession.on('will-download', (_e, item) => {
    const folder = saveFolder()
    const tell = (file: string, error?: string) => win?.webContents.send('saved', { file, folder: path.dirname(file), error })
    let file: string
    try {
      mkdirSync(folder, { recursive: true })
      file = path.join(folder, unusedName(folder, item.getFilename()))
      item.setSavePath(file)
    } catch {
      // Windows can protect the Videos folder. Then the usual "Save as" window appears.
      return void item.once('done', (_e2, state) => {
        if (state === 'completed') tell(item.getSavePath())
      })
    }
    item.once('done', (_e2, state) => {
      if (state !== 'completed') return tell(file, `The file couldn’t be saved in ${folder}. Is the disk full?`)
      tell(file)
    })
  })
}

/** Only what is inside a folder with videos can be opened from the page. */
const mine = (what: unknown) => {
  const file = path.resolve(String(what))
  return isSaved(file) && existsSync(file) ? file : null
}

/** Asks where new videos should go. */
async function askFolder() {
  const now = saveFolder()
  const { canceled, filePaths: [folder] } = await dialog.showOpenDialog(win!, {
    title: say('Where should your videos go?', 'Video kamu mau disimpan di mana?'), buttonLabel: say('Save videos here', 'Simpan di sini'),
    defaultPath: existsSync(now) ? now : app.getPath('videos'), properties: ['openDirectory', 'createDirectory'],
  })
  if (canceled || !folder) return {}
  try {
    chooseFolder(folder)
    return { folder }
  } catch {
    return { error: `Nothing can be saved in ${folder}. Check that its drive is connected, or choose another folder.` }
  }
}
const mineToOpen = (name: unknown) => { const f = mine(name); return f && /\.(mp4|png|jpg)$/.test(f) ? f : null }

function openWindow() {
  win = new BrowserWindow({
    title: TITLE, width: 1280, height: 720, minWidth: 900, minHeight: 500, show: false, autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff', icon: path.join(__dirname, 'icon.png'),
    // Progress has to keep coming while the window is minimised.
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  })
  // Made to fill a laptop's screen.
  win.once('ready-to-show', () => { win?.maximize(); win?.show() })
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
      type: 'question', title: TITLE, message: say('A video is still being made.', 'Masih ada video yang sedang dibuat.'),
      detail: say('If you close the app now, it stays in the queue and starts from the beginning next time.', 'Kalau aplikasi ditutup sekarang, video itu tetap ada di antrean dan dimulai dari awal lain kali.'),
      buttons: [say('Keep recording', 'Lanjutkan merekam'), say('Close anyway', 'Tetap tutup')], defaultId: 0, cancelId: 0, noLink: true,
    }).then(({ response }) => {
      asking = false
      if (response === 1) win?.destroy()
    })
  })
  win.on('closed', () => { win = null })
  void win.loadURL(`${origin}/?lang=${indonesian ? 'id' : 'en'}`)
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
    if (recording) awake ??= powerSaveBlocker.start('prevent-app-suspension')
    else if (awake !== null) { powerSaveBlocker.stop(awake); awake = null }
    win?.setProgressBar(typeof progress === 'number' ? Math.min(1, Math.max(0.01, progress)) : -1)
  })
  ipcMain.on('language', (_e, lang) => { indonesian = lang === 'id' })
  ipcMain.on('open', (_e, name) => { const f = mineToOpen(name); if (f) void shell.openPath(f) })
  ipcMain.on('folder', (_e, name) => {
    // A folder that was deleted meanwhile: then the one with all videos.
    const f = mine(name)
    const open = f && statSync(f).isDirectory() ? f : saveFolder()
    if (existsSync(open)) void shell.openPath(open)
  })
  ipcMain.handle('choose-folder', askFolder)
  ipcMain.handle('sleep', sleep)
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
    indonesian = (app.getPreferredSystemLanguages()[0] ?? '').startsWith('id')
    saveDownloads()
    await startServer()
    openWindow()
  }).catch((e: Error) => {
    dialog.showErrorBox(TITLE, e.message)
    leaving = true
    app.exit(1)
  })
}
