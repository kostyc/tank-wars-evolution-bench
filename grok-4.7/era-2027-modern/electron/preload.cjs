const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("tanksave", {
  load: () => ipcRenderer.invoke("save:load"),
  store: (data) => ipcRenderer.invoke("save:store", data),
  quit: () => ipcRenderer.invoke("app:quit"),
  fullscreen: () => ipcRenderer.invoke("app:fullscreen"),
});
