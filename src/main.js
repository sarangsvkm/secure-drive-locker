import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  powerMonitor,
  shell,
} from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { fileURLToPath } from 'node:url';
import {
  clearQuickUnlock,
  getAuthState,
  saveHelloCredential,
  storeQuickUnlock,
  unlockStoredSecret,
  unlockSecretWithPin,
} from './auth';
import { loadAppEnv } from './env';
import { getDrivePath, getLockerStatus, mount, unmount } from './veracrypt';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ENV = loadAppEnv();
const POLL_INTERVAL_MS = 3000;
const AUTO_LOCK_SECONDS = Number(APP_ENV.AUTO_LOCK_SECONDS || '300');
const APP_ICON_PATH = path.join(process.cwd(), 'build', 'icon.png');
const APP_ICON_ICO_PATH = path.join(process.cwd(), 'src', '.icon-ico', 'icon.ico');

let mainWindow;
let tray;
let isQuitting = false;
let monitorTimer;
let lastStatusSignature = '';
let didAutoPromptForCurrentInsert = false;
let lastTransientMessage = '';
let rendererServer;

if (started) {
  app.quit();
}

function createTrayIcon() {
  const iconPath = process.platform === 'win32' ? APP_ICON_ICO_PATH : APP_ICON_PATH;
  const icon = nativeImage.createFromPath(iconPath);

  if (!icon.isEmpty()) {
    return icon;
  }

  return nativeImage.createFromPath(APP_ICON_PATH);
}

function buildStatusPayload() {
  return {
    ...getLockerStatus(),
    autoLockSeconds: AUTO_LOCK_SECONDS,
    auth: getAuthState(),
    transientMessage: lastTransientMessage || undefined,
  };
}

function showMainWindow() {
  if (!mainWindow) {
    return;
  }

  mainWindow.show();
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.focus();
}

function broadcastStatus() {
  const status = buildStatusPayload();
  const signature = JSON.stringify(status);

  if (signature !== lastStatusSignature) {
    lastStatusSignature = signature;
    mainWindow?.webContents.send('locker-status-changed', status);
  }

  return status;
}

function updateAutoPopup(status) {
  if (!status.containerAvailable) {
    didAutoPromptForCurrentInsert = false;
    return;
  }

  if (status.mounted) {
    didAutoPromptForCurrentInsert = true;
    return;
  }

  if (!didAutoPromptForCurrentInsert) {
    showMainWindow();
    didAutoPromptForCurrentInsert = true;
  }
}

async function attemptUnlock(password) {
  try {
    await mount(password);
    await shell.openPath(getDrivePath());
    lastTransientMessage = '';
    return 'Unlocked';
  } catch (error) {
    lastTransientMessage = error.message;
    showMainWindow();
    throw error;
  } finally {
    broadcastStatus();
  }
}

async function attemptLock(message) {
  try {
    await unmount();
    lastTransientMessage = message || 'Drive locked.';
    return 'Locked';
  } catch (error) {
    lastTransientMessage = error.message;
    throw error;
  } finally {
    broadcastStatus();
  }
}

function startDriveMonitor() {
  const checkStatus = async () => {
    const status = getLockerStatus();

    if (status.mounted && AUTO_LOCK_SECONDS > 0) {
      const idleSeconds = powerMonitor.getSystemIdleTime();
      if (idleSeconds >= AUTO_LOCK_SECONDS) {
        try {
          await attemptLock(
            `Drive auto-locked after ${AUTO_LOCK_SECONDS} seconds of inactivity.`,
          );
        } catch {
          return;
        }
      }
    }

    updateAutoPopup(broadcastStatus());
  };

  void checkStatus();
  monitorTimer = setInterval(() => {
    void checkStatus();
  }, POLL_INTERVAL_MS);
}

async function lockFromTray() {
  try {
    await attemptLock('Drive locked from tray.');
  } catch {
    return;
  }
}

function createTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('Secure Drive Locker');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Locker', click: showMainWindow },
      { label: 'Lock Drive', click: lockFromTray },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on('double-click', showMainWindow);
}

function getRendererRoot() {
  return path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}`);
}

function getMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();

  if (extension === '.html') {
    return 'text/html; charset=utf-8';
  }
  if (extension === '.js') {
    return 'text/javascript; charset=utf-8';
  }
  if (extension === '.css') {
    return 'text/css; charset=utf-8';
  }
  if (extension === '.json') {
    return 'application/json; charset=utf-8';
  }
  if (extension === '.svg') {
    return 'image/svg+xml';
  }
  if (extension === '.png') {
    return 'image/png';
  }
  if (extension === '.jpg' || extension === '.jpeg') {
    return 'image/jpeg';
  }

  return 'application/octet-stream';
}

async function ensureRendererServer() {
  if (rendererServer) {
    return rendererServer;
  }

  const rendererRoot = getRendererRoot();

  rendererServer = http.createServer((request, response) => {
    const requestPath = new URL(request.url || '/', 'http://localhost').pathname;
    const normalizedPath = requestPath === '/' ? '/index.html' : requestPath;
    const candidatePath = path.normalize(path.join(rendererRoot, normalizedPath));

    if (!candidatePath.startsWith(rendererRoot)) {
      response.writeHead(403);
      response.end('Forbidden');
      return;
    }

    if (!fs.existsSync(candidatePath) || fs.statSync(candidatePath).isDirectory()) {
      response.writeHead(404);
      response.end('Not found');
      return;
    }

    response.writeHead(200, { 'Content-Type': getMimeType(candidatePath) });
    fs.createReadStream(candidatePath).pipe(response);
  });

  await new Promise((resolve, reject) => {
    rendererServer.once('error', reject);
    rendererServer.listen(0, '127.0.0.1', resolve);
  });

  return rendererServer;
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 410,
    height: 620,
    resizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#08111f',
    icon: APP_ICON_PATH,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('close', (event) => {
    if (isQuitting) {
      return;
    }

    event.preventDefault();
    mainWindow.hide();
  });

  mainWindow.once('ready-to-show', () => {
    showMainWindow();
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    const server = await ensureRendererServer();
    const { port } = server.address();
    await mainWindow.loadURL(`http://localhost:${port}`);
  }
}

app.whenReady().then(() => {
  if (process.platform === 'win32') {
    app.setLoginItemSettings({
      openAtLogin: true,
      path: process.execPath,
    });
  }

  ipcMain.handle('unlock', async (_event, password) => {
    if (typeof password !== 'string' || password.trim() === '') {
      throw new Error('Password is required');
    }

    return attemptUnlock(password);
  });

  ipcMain.handle('unlock-with-pin', async (_event, pin) => {
    const password = unlockSecretWithPin(pin);
    return attemptUnlock(password);
  });

  ipcMain.handle('unlock-with-hello', async () => {
    const password = unlockStoredSecret();
    return attemptUnlock(password);
  });

  ipcMain.handle('lock', async () => attemptLock('Drive locked.'));
  ipcMain.handle('get-status', () => broadcastStatus());
  ipcMain.handle('show-window', () => {
    showMainWindow();
    return true;
  });
  ipcMain.handle('get-auth-state', () => getAuthState());
  ipcMain.handle('setup-quick-unlock', (_event, payload) =>
    storeQuickUnlock(payload.pin, payload.password),
  );
  ipcMain.handle('clear-quick-unlock', () => clearQuickUnlock());
  ipcMain.handle('save-hello-credential', (_event, credentialId) =>
    saveHelloCredential(credentialId),
  );

  void createWindow();
  createTray();
  startDriveMonitor();
  broadcastStatus();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
      broadcastStatus();
    } else {
      showMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (monitorTimer) {
    clearInterval(monitorTimer);
  }
  rendererServer?.close();
  tray?.destroy();
});
