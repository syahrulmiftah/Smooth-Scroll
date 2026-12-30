const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  onSaved: (tell) => {
    const hear = (_event, saved) => tell(saved)
    ipcRenderer.on('saved', hear)
    return () => { ipcRenderer.off('saved', hear) }
  },
  open: (name) => ipcRenderer.send('open', name),
  show: (name) => ipcRenderer.send('show', name),
  busy: (progress) => ipcRenderer.send('busy', progress),
})
