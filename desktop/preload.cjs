const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  onSaved: (tell) => {
    const hear = (_event, saved) => tell(saved)
    ipcRenderer.on('saved', hear)
    return () => { ipcRenderer.off('saved', hear) }
  },
  open: (name) => ipcRenderer.send('open', name),
  show: (name) => ipcRenderer.send('show', name),
  folder: (name) => ipcRenderer.send('folder', name),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  language: (lang) => ipcRenderer.send('language', lang),
  notify: (title, text) => ipcRenderer.send('notify', title, text),
  busy: (progress) => ipcRenderer.send('busy', progress),
  sleep: () => ipcRenderer.invoke('sleep'),
})
