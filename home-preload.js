const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('waylineHome', {
  open: value => ipcRenderer.invoke('wayline:home-submit', value),
  customize: key => ipcRenderer.invoke('wayline:customize', key),
  appearance: () => ipcRenderer.invoke('wayline:appearance'),
  account: () => ipcRenderer.invoke('wayline:account-state'),
  onAccount: callback => { ipcRenderer.on('wayline:account-changed', (_event, value) => callback(value)); },
  onWallpaperSettings: callback => { ipcRenderer.on('wayline:open-wallpaper-settings', () => callback()); },
  updateAppearance: (value, profileId) => ipcRenderer.invoke('wayline:appearance-update', value, profileId),
  updateWallpaper: (value, profileId) => ipcRenderer.invoke('wayline:wallpaper-update', value, profileId),
  onAppearance: callback => { ipcRenderer.on('wayline:appearance-changed', (_event, value) => callback(value)); }
});
