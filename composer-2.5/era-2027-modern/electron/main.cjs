const { app, BrowserWindow, globalShortcut } = require("electron");
const path = require("path");

const isDev = !app.isPackaged;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 400,
    backgroundColor: "#000000",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
    title: "Tank Wars Evolution (2027 Modern)",
  });

  if (isDev) {
    win.loadURL("http://localhost:5173");
  } else {
    win.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  win.webContents.on("before-input-event", (_event, input) => {
    if (input.meta && input.key === "q") {
      app.quit();
    }
    if (
      input.key === "f" &&
      (input.meta || input.control) &&
      input.meta !== input.control
    ) {
      win.setFullScreen(!win.isFullScreen());
    }
    if (input.key === "F" && !input.meta && !input.control) {
      win.webContents.send("toggle-fullscreen");
    }
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});