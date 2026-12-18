const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('library', {
  run: (action, value) => ipcRenderer.invoke('wayline:library', action, value),
  onAppearance: callback => { ipcRenderer.on('wayline:appearance-changed', (_,data) => callback(data)); },
  onSection: callback => { ipcRenderer.on('wayline:library-section', (_event, name) => callback(name)); },
  onDownloadsChanged: callback => { ipcRenderer.on('wayline:downloads-changed', (_event, value) => callback(value)); }
});
