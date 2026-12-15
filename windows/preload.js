// The narrow bridge between the page and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mk', {
  xtream: (a) => ipcRenderer.invoke('xtream', a),
  load: () => ipcRenderer.invoke('load'),
  save: (d) => ipcRenderer.invoke('save', d),
  encrypt: (s) => ipcRenderer.invoke('encrypt', s),
  decrypt: (s) => ipcRenderer.invoke('decrypt', s),
  fullscreen: (on) => ipcRenderer.invoke('fullscreen', on),
  open: (url) => ipcRenderer.invoke('open', url),
  info: () => ipcRenderer.invoke('info'),
  capture: (name) => ipcRenderer.invoke('capture', name),
  shotsMode: () => ipcRenderer.invoke('shotsMode'),
  quit: () => ipcRenderer.invoke('quit'),
  onFullscreen: (fn) => ipcRenderer.on('fullscreen', (_e, v) => fn(v)),
});
