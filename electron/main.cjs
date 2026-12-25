const { app, BrowserWindow, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const SERVER_URL = (process.env.CLEAN_YT_SERVER_URL || '').trim();
const isWindows = process.platform === 'win32';
const TITLEBAR_HEIGHT = 56; // Matches Tailwind h-14 header height

const THEME_PALETTE = {
  dark: {
    background: '#0f0f0f',
    symbol: '#f1f1f1',
  },
  light: {
    background: '#ffffff',
    symbol: '#0f0f0f',
  },
};

let mainWindow = null;

function getThemeFilePath() {
  return path.join(app.getPath('userData'), 'window-theme.json');
}

function normalizeTheme(value) {
  return value === 'light' ? 'light' : 'dark';
}

function loadSavedTheme() {
  try {
    const raw = fs.readFileSync(getThemeFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return normalizeTheme(parsed?.theme);
  } catch {
    return 'dark';
  }
}

function saveTheme(theme) {
  try {
    fs.writeFileSync(
      getThemeFilePath(),
      JSON.stringify({ theme: normalizeTheme(theme) }),
      'utf8'
    );
  } catch {
    // ignore non-critical persistence errors
  }
}

function getTitleBarOverlay(theme) {
  const colors = THEME_PALETTE[normalizeTheme(theme)];
  return {
    color: colors.background,
    symbolColor: colors.symbol,
    height: TITLEBAR_HEIGHT,
  };
}

function applyWindowTheme(win, theme) {
  if (!win || win.isDestroyed()) return;
  const next = normalizeTheme(theme);
  const colors = THEME_PALETTE[next];
  win.setBackgroundColor(colors.background);
  if (isWindows && typeof win.setTitleBarOverlay === 'function') {
    win.setTitleBarOverlay(getTitleBarOverlay(next));
  }
  saveTheme(next);
}

// Enforce single desktop instance
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function createWindow() {
  const initialTheme = loadSavedTheme();
  const initialColors = THEME_PALETTE[initialTheme];

  const windowOptions = {
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: initialColors.background,
    autoHideMenuBar: true,
    show: false,
    title: 'YouTube Чистый',
    icon: path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };

  if (isWindows) {
    // Merge native min/max/close window controls seamlessly into the app header
    windowOptions.titleBarStyle = 'hidden';
    windowOptions.titleBarOverlay = getTitleBarOverlay(initialTheme);
  }

  mainWindow = new BrowserWindow(windowOptions);
  mainWindow.setMenuBarVisibility(false);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Open external links safely in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (SERVER_URL && /^https?:\/\//i.test(SERVER_URL)) {
    const clean = SERVER_URL.replace(/\/+$/, '');
    mainWindow.loadURL(clean);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist-desktop', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.on('window:setTheme', (event, theme) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win !== mainWindow) return;
  applyWindowTheme(win, theme);
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
