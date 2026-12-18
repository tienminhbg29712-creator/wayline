const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mockAccount', {
  sync: profile => ipcRenderer.invoke('wayline:account-sync', profile),
  onAppearance: callback => { ipcRenderer.on('wayline:appearance-changed', (_,data) => callback(data)); },
  onNotify: callback => { ipcRenderer.on('wayline:notify', (_,text) => callback(text)); },
  present: (mode, fromMode, returnFocus = false) => ipcRenderer.send('wayline:account-present', mode, fromMode, returnFocus),
  size: height => ipcRenderer.send('wayline:account-size', height),
  wallpaperSettings: () => ipcRenderer.send('wayline:account-settings'),
  onOpen: callback => { ipcRenderer.on('wayline:account-open', () => callback()); },
  onDismiss: callback => { ipcRenderer.on('wayline:account-dismiss', () => callback()); },
  onSaveTheme: callback => {
    ipcRenderer.on('wayline:account-save-theme', (_event, change) => {
      const saved = callback(change);
      if (change.request !== undefined) ipcRenderer.send('wayline:account-theme-saved', change.request, saved);
    });
  }
});
