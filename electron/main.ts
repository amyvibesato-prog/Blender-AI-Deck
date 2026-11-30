import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
} from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import net from 'node:net';
import path from 'node:path';

type WindowMode = 'hud' | 'deck';

interface BoundsRect {
  x?: number;
  y?: number;
  width: number;
  height: number;
}

interface PersistedWindowState {
  mode: WindowMode;
  alwaysOnTop: boolean;
  deck: BoundsRect;
  hud: BoundsRect;
}

const DEFAULT_DECK_BOUNDS: BoundsRect = { width: 920, height: 660 };
const DEFAULT_HUD_BOUNDS: BoundsRect = { width: 620, height: 60 };
const HUD_HEIGHT = 60;

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let bridgeProcess: ChildProcess | null = null;
let isQuitting = false;
let currentMode: WindowMode = 'deck';
let currentAlwaysOnTop = true;

let windowState: PersistedWindowState = {
  mode: 'deck',
  alwaysOnTop: true,
  deck: { ...DEFAULT_DECK_BOUNDS },
  hud: { ...DEFAULT_HUD_BOUNDS },
};

function getDataDir(): string {
  if (process.platform === 'win32' && fsSync.existsSync('D:\\')) {
    return 'D:\\BlenderAIDeckData';
  }
  return path.join(app.getPath('documents'), 'BlenderAIDeckData');
}

function getWindowStatePath(): string {
  return path.join(getDataDir(), 'window-state.json');
}

function resolveSafeDataFile(fileName: string): string {
  const root = path.resolve(getDataDir());
  const cleanName = path.basename(String(fileName));
  if (!cleanName || cleanName === '.' || cleanName === '..') {
    throw new Error('Invalid data file name');
  }
  return path.join(root, cleanName);
}

function loadWindowState(): PersistedWindowState {
  try {
    const raw = fsSync.readFileSync(getWindowStatePath(), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedWindowState>;
    const deckW =
      typeof parsed.deck?.width === 'number' && parsed.deck.width >= 600
        ? parsed.deck.width
        : DEFAULT_DECK_BOUNDS.width;
    const deckH =
      typeof parsed.deck?.height === 'number' && parsed.deck.height >= 440
        ? parsed.deck.height
        : DEFAULT_DECK_BOUNDS.height;
    const hudW =
      typeof parsed.hud?.width === 'number' && parsed.hud.width >= 420
        ? parsed.hud.width
        : DEFAULT_HUD_BOUNDS.width;

    return {
      mode: parsed.mode === 'hud' ? 'hud' : 'deck',
      alwaysOnTop:
        typeof parsed.alwaysOnTop === 'boolean' ? parsed.alwaysOnTop : true,
      deck: {
        x: typeof parsed.deck?.x === 'number' ? parsed.deck.x : undefined,
        y: typeof parsed.deck?.y === 'number' ? parsed.deck.y : undefined,
        width: deckW,
        height: deckH,
      },
      hud: {
        x: typeof parsed.hud?.x === 'number' ? parsed.hud.x : undefined,
        y: typeof parsed.hud?.y === 'number' ? parsed.hud.y : undefined,
        width: hudW,
        height: HUD_HEIGHT,
      },
    };
  } catch {
    return {
      mode: 'deck',
      alwaysOnTop: true,
      deck: { ...DEFAULT_DECK_BOUNDS },
      hud: { ...DEFAULT_HUD_BOUNDS },
    };
  }
}

function saveWindowState(): void {
  try {
    fsSync.mkdirSync(getDataDir(), { recursive: true });
    if (mainWindow && !mainWindow.isDestroyed()) {
      const bounds = mainWindow.getBounds();
      if (currentMode === 'hud') {
        windowState.hud = {
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: HUD_HEIGHT,
        };
      } else {
        windowState.deck = {
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
        };
      }
    }
    windowState.mode = currentMode;
    windowState.alwaysOnTop = currentAlwaysOnTop;
    fsSync.writeFileSync(
      getWindowStatePath(),
      JSON.stringify(windowState, null, 2),
      'utf-8'
    );
  } catch {
    // Ignore persistence errors
  }
}

function clampToWorkArea(rect: BoundsRect): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const display =
    typeof rect.x === 'number' && typeof rect.y === 'number'
      ? screen.getDisplayNearestPoint({ x: rect.x, y: rect.y })
      : screen.getPrimaryDisplay();
  const wa = display.workArea;
  const width = Math.min(rect.width, wa.width);
  const height = Math.min(rect.height, wa.height);
  const x =
    typeof rect.x === 'number'
      ? Math.min(Math.max(rect.x, wa.x), wa.x + wa.width - width)
      : Math.round(wa.x + (wa.width - width) / 2);
  const y =
    typeof rect.y === 'number'
      ? Math.min(Math.max(rect.y, wa.y), wa.y + wa.height - height)
      : Math.round(wa.y + (wa.height - height) / 2);
  return { x, y, width, height };
}

function applyAlwaysOnTop(win: BrowserWindow, pinned: boolean): void {
  currentAlwaysOnTop = pinned;
  if (win.isDestroyed()) return;
  if (pinned) {
    win.setAlwaysOnTop(true, 'screen-saver');
  } else {
    win.setAlwaysOnTop(false);
  }
}

function applyWindowMode(mode: WindowMode): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  // Save current bounds before switching
  const currentBounds = mainWindow.getBounds();
  if (currentMode === 'hud') {
    windowState.hud = {
      x: currentBounds.x,
      y: currentBounds.y,
      width: currentBounds.width,
      height: HUD_HEIGHT,
    };
  } else {
    windowState.deck = {
      x: currentBounds.x,
      y: currentBounds.y,
      width: currentBounds.width,
      height: currentBounds.height,
    };
  }

  currentMode = mode;

  if (mode === 'hud') {
    mainWindow.setMinimumSize(420, HUD_HEIGHT);
    mainWindow.setMaximumSize(1020, HUD_HEIGHT);
    const target = clampToWorkArea({
      x: windowState.hud.x ?? currentBounds.x,
      y: windowState.hud.y ?? currentBounds.y,
      width: windowState.hud.width,
      height: HUD_HEIGHT,
    });
    mainWindow.setBounds(target, false);
  } else {
    mainWindow.setMaximumSize(4000, 4000);
    mainWindow.setMinimumSize(600, 440);
    const target = clampToWorkArea({
      x: windowState.deck.x ?? currentBounds.x,
      y: windowState.deck.y ?? currentBounds.y,
      width: windowState.deck.width,
      height: windowState.deck.height,
    });
    mainWindow.setBounds(target, false);
  }

  saveWindowState();
}

function getResourcePath(fileName: string): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, fileName)
    : path.join(__dirname, '..', 'build', fileName);
}

function createTray(): void {
  if (tray) return;
  const trayPng = getResourcePath('tray.png');
  const iconIco = getResourcePath('icon.ico');
  const imagePath = fsSync.existsSync(trayPng) ? trayPng : iconIco;
  if (!fsSync.existsSync(imagePath)) return;

  const img = nativeImage.createFromPath(imagePath);
  tray = new Tray(img);
  tray.setToolTip('Blender AI Deck');

  const rebuildMenu = () => {
    if (!tray) return;
    const isVisible = Boolean(mainWindow && mainWindow.isVisible());
    const contextMenu = Menu.buildFromTemplate([
      {
        label: isVisible ? 'Сховати вікно' : 'Показати вікно',
        click: () => {
          if (!mainWindow || mainWindow.isDestroyed()) return;
          if (mainWindow.isVisible()) {
            mainWindow.hide();
          } else {
            mainWindow.show();
            mainWindow.focus();
          }
          rebuildMenu();
        },
      },
      { type: 'separator' },
      {
        label: 'Compact HUD',
        click: () => {
          if (!mainWindow || mainWindow.isDestroyed()) return;
          applyWindowMode('hud');
          mainWindow.show();
          mainWindow.focus();
          mainWindow.webContents.send('deck:tray-mode-change', 'hud');
        },
      },
      {
        label: 'Expanded Deck',
        click: () => {
          if (!mainWindow || mainWindow.isDestroyed()) return;
          applyWindowMode('deck');
          mainWindow.show();
          mainWindow.focus();
          mainWindow.webContents.send('deck:tray-mode-change', 'deck');
        },
      },
      { type: 'separator' },
      {
        label: 'Вихід',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
  };

  rebuildMenu();
  tray.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
    rebuildMenu();
  });
}

function createMainWindow(): void {
  windowState = loadWindowState();
  currentMode = windowState.mode;
  currentAlwaysOnTop = windowState.alwaysOnTop;

  const initialBounds = clampToWorkArea(
    currentMode === 'hud' ? windowState.hud : windowState.deck
  );
  const iconPath = getResourcePath('icon.ico');

  const win = new BrowserWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    width: initialBounds.width,
    height: initialBounds.height,
    minWidth: currentMode === 'hud' ? 420 : 600,
    minHeight: currentMode === 'hud' ? HUD_HEIGHT : 440,
    maxWidth: currentMode === 'hud' ? 1020 : 4000,
    maxHeight: currentMode === 'hud' ? HUD_HEIGHT : 4000,
    frame: false,
    resizable: true,
    backgroundColor: '#13161D',
    autoHideMenuBar: true,
    show: false,
    icon: fsSync.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow = win;
  applyAlwaysOnTop(win, currentAlwaysOnTop);

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('moved', () => saveWindowState());
  win.on('resized', () => saveWindowState());

  win.on('close', (event) => {
    saveWindowState();
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('deck:set-always-on-top', (_e, pinned: boolean) => {
    if (mainWindow) {
      applyAlwaysOnTop(mainWindow, Boolean(pinned));
      saveWindowState();
    }
  });

  ipcMain.handle('deck:set-window-mode', (_e, mode: WindowMode) => {
    applyWindowMode(mode === 'hud' ? 'hud' : 'deck');
  });

  ipcMain.handle('deck:reset-window-bounds', (_e, mode: WindowMode) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mode === 'hud') {
      windowState.hud = { ...DEFAULT_HUD_BOUNDS };
    } else {
      windowState.deck = { ...DEFAULT_DECK_BOUNDS };
    }
    const target = clampToWorkArea(
      mode === 'hud' ? DEFAULT_HUD_BOUNDS : DEFAULT_DECK_BOUNDS
    );
    mainWindow.setBounds(target, true);
    saveWindowState();
  });

  ipcMain.handle('deck:minimize-to-tray', () => {
    mainWindow?.hide();
  });

  ipcMain.handle('deck:fs-get-data-dir', async () => {
    const dir = getDataDir();
    await fs.mkdir(dir, { recursive: true });
    return dir;
  });

  ipcMain.handle('deck:fs-read-json', async (_e, fileName: string) => {
    const filePath = resolveSafeDataFile(fileName);
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(raw);
    } catch {
      return null;
    }
  });

  ipcMain.handle(
    'deck:fs-write-json',
    async (_e, fileName: string, data: unknown) => {
      const dir = getDataDir();
      await fs.mkdir(dir, { recursive: true });
      const filePath = resolveSafeDataFile(fileName);
      await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
    }
  );

  ipcMain.handle('deck:fs-clear-all', async () => {
    const dir = getDataDir();
    try {
      const entries = await fs.readdir(dir);
      for (const entry of entries) {
        if (entry.endsWith('.json') && entry !== 'window-state.json') {
          await fs.unlink(path.join(dir, entry));
        }
      }
    } catch {
      // Ignore if directory does not exist yet
    }
  });
}

function isPortOpen(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    sock.setTimeout(400);
    sock.once('connect', () => {
      sock.destroy();
      resolve(true);
    });
    sock.once('timeout', () => {
      sock.destroy();
      resolve(false);
    });
    sock.once('error', () => {
      sock.destroy();
      resolve(false);
    });
    sock.connect(port, host);
  });
}

async function startLocalBridgeIfNeeded(): Promise<void> {
  if (bridgeProcess && !bridgeProcess.killed) return;
  const alreadyRunning = await isPortOpen('127.0.0.1', 8765);
  if (alreadyRunning) return;

  const pythonCandidates = [
    'D:\\Projects\\Blender-AI-Deck\\.venv\\Scripts\\python.exe',
    'D:\\MonoScreen\\.venv\\Scripts\\python.exe',
  ];
  const scriptCandidates = [
    'D:\\Projects\\Blender-AI-Deck\\bridge\\bridge_server.py',
    path.join(app.getAppPath(), '..', 'bridge', 'bridge_server.py'),
  ];

  const pythonExe = pythonCandidates.find((p) => fsSync.existsSync(p));
  const scriptPath = scriptCandidates.find((p) => fsSync.existsSync(p));
  if (!pythonExe || !scriptPath) return;

  try {
    bridgeProcess = spawn(pythonExe, [scriptPath], {
      windowsHide: true,
      stdio: 'ignore',
      detached: false,
    });
    bridgeProcess.on('exit', () => {
      bridgeProcess = null;
    });
  } catch {
    bridgeProcess = null;
  }
}

function stopLocalBridge(): void {
  if (bridgeProcess && !bridgeProcess.killed) {
    try {
      bridgeProcess.kill();
    } catch {
      // Ignore
    }
  }
  bridgeProcess = null;
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (!mainWindow.isVisible()) mainWindow.show();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    registerIpcHandlers();
    void startLocalBridgeIfNeeded();
    createMainWindow();
    createTray();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    saveWindowState();
    stopLocalBridge();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit();
    }
  });
}
