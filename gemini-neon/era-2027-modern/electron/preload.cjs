const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tankWarsStorage', {
  loadSettings: () => ipcRenderer.sendSync('settings:load'),
  saveSettings: (data) => ipcRenderer.send('settings:save', data),
  toggleFullscreen: () => ipcRenderer.send('window:toggle-fullscreen'),
  quitApp: () => ipcRenderer.send('app:quit'),
});
