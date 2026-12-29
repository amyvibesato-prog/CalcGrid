import { app, BrowserWindow, dialog, ipcMain, screen, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import fs from 'fs';
import path from 'path';
import type { UpdaterState } from '../src/types/desktopBridge';

interface WindowState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

const DEFAULT_WINDOW_STATE: WindowState = {
  width: 1220,
  height: 780,
  isMaximized: false,
};

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB safety limit

let mainWindow: BrowserWindow | null = null;
let saveBoundsTimer: NodeJS.Timeout | null = null;
let isQuittingForUpdate = false;

let updaterState: UpdaterState = {
  status: app.isPackaged ? 'idle' : 'unsupported',
  currentVersion: app.getVersion(),
};

function getWindowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function isRectVisibleOnAnyDisplay(state: WindowState): boolean {
  if (typeof state.x !== 'number' || typeof state.y !== 'number') {
    return false;
  }
  const displays = screen.getAllDisplays();
  return displays.some((display) => {
    const area = display.workArea;
    const overlapX = Math.max(
      0,
      Math.min(state.x! + state.width, area.x + area.width) - Math.max(state.x!, area.x)
    );
    const overlapY = Math.max(
      0,
      Math.min(state.y! + state.height, area.y + area.height) - Math.max(state.y!, area.y)
    );
    return overlapX >= 100 && overlapY >= 80;
  });
}

function loadWindowState(): WindowState {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<WindowState>;
    const width =
      typeof parsed.width === 'number' && parsed.width >= 640 ? Math.round(parsed.width) : DEFAULT_WINDOW_STATE.width;
    const height =
      typeof parsed.height === 'number' && parsed.height >= 480 ? Math.round(parsed.height) : DEFAULT_WINDOW_STATE.height;

    const candidate: WindowState = {
      width,
      height,
      x: typeof parsed.x === 'number' ? Math.round(parsed.x) : undefined,
      y: typeof parsed.y === 'number' ? Math.round(parsed.y) : undefined,
      isMaximized: Boolean(parsed.isMaximized),
    };

    if (!isRectVisibleOnAnyDisplay(candidate)) {
      delete candidate.x;
      delete candidate.y;
    }

    return candidate;
  } catch {
    return { ...DEFAULT_WINDOW_STATE };
  }
}

function saveWindowState(win: BrowserWindow): void {
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    const nextState: WindowState = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    };
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(nextState, null, 2), 'utf-8');
  } catch {
    // Ignore persistence write errors
  }
}

function scheduleSaveWindowState(win: BrowserWindow): void {
  if (saveBoundsTimer) {
    clearTimeout(saveBoundsTimer);
  }
  saveBoundsTimer = setTimeout(() => {
    if (!win.isDestroyed()) {
      saveWindowState(win);
    }
  }, 300);
}

function emitUpdaterState(next: Partial<UpdaterState>): void {
  updaterState = {
    ...updaterState,
    ...next,
    currentVersion: app.getVersion(),
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:state', updaterState);
  }
}

function sanitizeFilename(input: unknown, fallback: string, ext: '.json' | '.md'): string {
  if (typeof input !== 'string' || !input.trim()) {
    return fallback;
  }
  const base = path.basename(input.trim()).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
  if (!base) return fallback;
  return base.toLowerCase().endsWith(ext) ? base : `${base}${ext}`;
}

function setupAutoUpdater(): void {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    emitUpdaterState({ status: 'checking', error: undefined });
  });

  autoUpdater.on('update-available', (info) => {
    emitUpdaterState({
      status: 'available',
      availableVersion: info.version,
      progress: undefined,
      error: undefined,
    });
  });

  autoUpdater.on('update-not-available', () => {
    emitUpdaterState({
      status: 'not-available',
      availableVersion: undefined,
      progress: undefined,
      error: undefined,
    });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    emitUpdaterState({
      status: 'downloading',
      progress: Math.round(progressObj.percent),
      error: undefined,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    emitUpdaterState({
      status: 'downloaded',
      availableVersion: info.version,
      progress: 100,
      error: undefined,
    });
  });

  autoUpdater.on('error', (err) => {
    emitUpdaterState({
      status: 'error',
      error: err instanceof Error ? err.message : 'Помилка перевірки оновлень',
    });
  });
}

function createMainWindow(): BrowserWindow {
  const winState = loadWindowState();
  const iconPath = path.join(__dirname, '../build/icon.ico');

  const win = new BrowserWindow({
    width: winState.width,
    height: winState.height,
    x: winState.x,
    y: winState.y,
    minWidth: 720,
    minHeight: 520,
    frame: false,
    backgroundColor: '#050505',
    show: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  if (winState.isMaximized) {
    win.maximize();
  }

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('resize', () => scheduleSaveWindowState(win));
  win.on('move', () => scheduleSaveWindowState(win));
  win.on('maximize', () => {
    win.webContents.send('window:maximized-changed', true);
    scheduleSaveWindowState(win);
  });
  win.on('unmaximize', () => {
    win.webContents.send('window:maximized-changed', false);
    scheduleSaveWindowState(win);
  });
  win.on('close', () => {
    if (!isQuittingForUpdate) {
      saveWindowState(win);
    }
  });

  // Security: restrict navigation and external links to http/https only
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:maximize-toggle', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });

  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('window:is-maximized', () => {
    return mainWindow ? mainWindow.isMaximized() : false;
  });

  ipcMain.handle('fs:save-json', async (_event, payload: unknown) => {
    if (!mainWindow || typeof payload !== 'object' || payload === null) {
      return { canceled: true };
    }
    const { defaultFilename, content } = payload as { defaultFilename?: unknown; content?: unknown };
    if (typeof content !== 'string' || Buffer.byteLength(content, 'utf-8') > MAX_FILE_BYTES) {
      throw new Error('Некоректний вміст файлу для збереження');
    }

    const safeName = sanitizeFilename(defaultFilename, 'CalcGrid.json', '.json');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Зберегти сесію CalcGrid (.json)',
      defaultPath: safeName,
      filters: [{ name: 'Сесія CalcGrid (*.json)', extensions: ['json'] }],
    });

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    fs.writeFileSync(path.resolve(result.filePath), content, 'utf-8');
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle('fs:open-json', async () => {
    if (!mainWindow) {
      return { canceled: true };
    }

    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Відкрити сесію CalcGrid (.json)',
      properties: ['openFile'],
      filters: [{ name: 'Сесія CalcGrid (*.json)', extensions: ['json'] }],
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const resolvedPath = path.resolve(result.filePaths[0]);
    const stats = fs.statSync(resolvedPath);
    if (stats.size > MAX_FILE_BYTES) {
      throw new Error('Файл занадто великий');
    }

    const content = fs.readFileSync(resolvedPath, 'utf-8');
    return { canceled: false, filePath: resolvedPath, content };
  });

  ipcMain.handle('fs:save-markdown', async (_event, payload: unknown) => {
    if (!mainWindow || typeof payload !== 'object' || payload === null) {
      return { canceled: true };
    }
    const { defaultFilename, content } = payload as { defaultFilename?: unknown; content?: unknown };
    if (typeof content !== 'string' || Buffer.byteLength(content, 'utf-8') > MAX_FILE_BYTES) {
      throw new Error('Некоректний вміст звіту для збереження');
    }

    const safeName = sanitizeFilename(defaultFilename, 'CalcGrid.md', '.md');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Зберегти звіт CalcGrid (.md)',
      defaultPath: safeName,
      filters: [{ name: 'Markdown (*.md)', extensions: ['md'] }],
    });

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    fs.writeFileSync(path.resolve(result.filePath), content, 'utf-8');
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle('updater:get-state', () => updaterState);

  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged) {
      emitUpdaterState({ status: 'unsupported', error: undefined });
      return updaterState;
    }
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      emitUpdaterState({
        status: 'error',
        error: err instanceof Error ? err.message : 'Помилка перевірки оновлень',
      });
    }
    return updaterState;
  });

  ipcMain.handle('updater:download', async () => {
    if (!app.isPackaged) {
      return updaterState;
    }
    try {
      emitUpdaterState({ status: 'downloading', progress: 0, error: undefined });
      await autoUpdater.downloadUpdate();
    } catch (err) {
      emitUpdaterState({
        status: 'error',
        error: err instanceof Error ? err.message : 'Не вдалося завантажити оновлення',
      });
    }
    return updaterState;
  });

  ipcMain.on('updater:install', () => {
    if (!app.isPackaged) return;
    isQuittingForUpdate = true;
    if (saveBoundsTimer) {
      clearTimeout(saveBoundsTimer);
    }
    autoUpdater.quitAndInstall(false, true);
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    setupAutoUpdater();
    registerIpcHandlers();
    mainWindow = createMainWindow();

    // Silent update check 4.5s after launch (packaged builds only; network errors silently ignored)
    if (app.isPackaged) {
      setTimeout(() => {
        autoUpdater.checkForUpdates().catch(() => {
          emitUpdaterState({ status: 'idle', error: undefined });
        });
      }, 4500);
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
