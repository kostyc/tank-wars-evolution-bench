const { app, BrowserWindow, ipcMain } = require("electron");
const fs = require("fs");
const path = require("path");

const isDev = process.argv.includes("--dev");

function savePath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 520,
    backgroundColor: "#071018",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, "..", "src", "index.html"));
  if (isDev) win.webContents.openDevTools({ mode: "detach" });

  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "q" && input.meta) {
      app.quit();
    }
    if (input.type === "keyDown" && input.key === "f" && input.meta && input.control) {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
}

app.whenReady().then(() => {
  ipcMain.handle("save:load", () => {
    try {
      return JSON.parse(fs.readFileSync(savePath(), "utf8"));
    } catch {
      return null;
    }
  });
  ipcMain.handle("save:store", (_e, data) => {
    fs.mkdirSync(path.dirname(savePath()), { recursive: true });
    fs.writeFileSync(savePath(), JSON.stringify(data));
    return true;
  });
  ipcMain.handle("app:quit", () => app.quit());
  ipcMain.handle("app:fullscreen", (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (win) win.setFullScreen(!win.isFullScreen());
  });
  createWindow();
});

app.on("window-all-closed", () => app.quit());
