const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wayline', {
  state: () => ipcRenderer.invoke('wayline:state'),
  account: () => ipcRenderer.invoke('wayline:account-state'),
  onAccount: callback => { ipcRenderer.on('wayline:account-changed', (_event, value) => callback(value)); },
  onFocusAccount: callback => { ipcRenderer.on('wayline:focus-account', () => callback()); },
  appearance: () => ipcRenderer.invoke('wayline:appearance'),
  onAppearance: callback => { ipcRenderer.on('wayline:appearance-changed', (_event, value) => callback(value)); },
  action: (name, value) => ipcRenderer.invoke('wayline:action', name, value),
  onState: callback => { ipcRenderer.on('wayline:state-changed', (_event, state) => callback(state)); },
  onFocusAddress: callback => { ipcRenderer.on('wayline:focus-address', () => callback()); },
  findInPage: (text, action) => ipcRenderer.invoke('wayline:find-in-page', { text, action }),
  onFoundInPage: callback => { ipcRenderer.on('wayline:found-in-page', (_event, value) => callback(value)); },
  onLayer: callback => { ipcRenderer.on('wayline:layer', (_,data) => callback(data)); },
  onHighlight: callback => { ipcRenderer.on('wayline:highlight', (_,index) => callback(index)); }
});
