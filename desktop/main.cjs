const { app, BrowserWindow, dialog, session } = require("electron");
const { spawn, spawnSync } = require("child_process");
const http = require("http");
const net = require("net");
const path = require("path");

let backendProcess = null;
let mainWindow = null;
let quitting = false;

function findPort(preferred) {
  return new Promise((resolve, reject) => {
    const probe = (port) => {
      const server = net.createServer();
      server.once("error", () => {
        const fallback = net.createServer();
        fallback.once("error", reject);
        fallback.listen(0, "127.0.0.1", () => {
          const { port: freePort } = fallback.address();
          fallback.close(() => resolve(freePort));
        });
      });
      server.listen(port, "127.0.0.1", () => {
        server.close(() => resolve(port));
      });
    };
    probe(preferred);
  });
}

function checkHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: "127.0.0.1", port, path: "/health", timeout: 1500 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      },
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForBackend(port, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkHealth(port)) return true;
    if (backendProcess && backendProcess.exitCode !== null) return false;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}

async function startBackend() {
  const port = await findPort(8000);
  const packaged = app.isPackaged;
  let command;
  let args;
  let cwd;

  if (packaged) {
    command = path.join(
      process.resourcesPath,
      "backend",
      "flyingsword-backend.exe",
    );
    args = [];
    cwd = path.dirname(command);
  } else {
    command = process.env.FLYINGSWORD_PYTHON || "python";
    args = [path.join(__dirname, "backend_entry.py")];
    cwd = path.join(__dirname, "..");
  }

  backendProcess = spawn(command, args, {
    cwd,
    env: {
      ...process.env,
      FLYINGSWORD_PORT: String(port),
      PYTHONUNBUFFERED: "1",
    },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  backendProcess.stdout?.on("data", (data) => {
    console.log(`[backend] ${data.toString().trim()}`);
  });
  backendProcess.stderr?.on("data", (data) => {
    console.error(`[backend] ${data.toString().trim()}`);
  });
  backendProcess.on("exit", (code) => {
    backendProcess = null;
    if (!quitting && code !== 0) {
      dialog.showErrorBox(
        "flyingsword backend stopped",
        `The local inference service exited unexpectedly (code ${code}).`,
      );
    }
  });

  const ready = await waitForBackend(port);
  if (!ready) {
    throw new Error("本地推理服务启动超时，请检查后端日志。");
  }
  return port;
}

function stopBackend() {
  const child = backendProcess;
  backendProcess = null;
  if (!child || !child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      windowsHide: true,
    });
  } else {
    child.kill();
  }
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: "#04070c",
    title: "flyingsword · 手势飞剑",
    icon: path.join(__dirname, "assets", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadURL(`http://127.0.0.1:${port}/`);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    // Allow camera access for MediaPipe hand tracking inside the app window.
    session.defaultSession.setPermissionRequestHandler(
      (_webContents, permission, callback) => {
        callback(permission === "media");
      },
    );
    session.defaultSession.setPermissionCheckHandler(
      (_webContents, permission) => permission === "media",
    );

    try {
      const port = await startBackend();
      createWindow(port);
    } catch (error) {
      dialog.showErrorBox(
        "flyingsword 启动失败",
        error instanceof Error ? error.message : String(error),
      );
      app.quit();
    }
  });

  app.on("before-quit", () => {
    quitting = true;
    stopBackend();
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}
