// WINX Estimator Pro — Electron main process.
// Security: context isolation, no node integration, sandboxed renderer, strict CSP,
// a private app:// protocol serving only the bundled files, no remote content.
// Data: one SQLite file in the user's data folder (or next to the portable .exe),
// written atomically; backups are plain files in a backups/ sub-folder.
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell } from 'electron';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const SCHEME = 'app';
const HOST = 'winx';
const DB_FILE = 'winx.sqlite';
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

app.setName('WINX Estimator Pro');
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

// ------------------------------------------------------------------ data folder

function dataDir(): string {
  // Portable build: keep data beside the executable so the folder can be carried on a USB stick.
  const portable = process.env.PORTABLE_EXECUTABLE_DIR;
  const dir = portable ? join(portable, 'WINX-Data') : join(app.getPath('userData'), 'data');
  mkdirSync(join(dir, 'backups'), { recursive: true });
  return dir;
}

interface BackupInfo {
  id: string;
  label: string;
  createdAt: string;
  sizeBytes: number;
}

function writeAtomic(file: string, bytes: Uint8Array) {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, bytes);
  if (existsSync(file)) copyFileSync(file, `${file}.prev`); // last good copy
  renameSync(tmp, file);
}

function backupCreate(bytes: Uint8Array, label: string): BackupInfo {
  const createdAt = new Date().toISOString();
  const id = `${createdAt.replace(/[:.]/g, '-')}_${Math.random().toString(36).slice(2, 8)}`;
  const dir = join(dataDir(), 'backups');
  writeFileSync(join(dir, `${id}.winxbackup`), bytes);
  const info: BackupInfo = { id, label: String(label).slice(0, 200), createdAt, sizeBytes: bytes.byteLength };
  writeFileSync(join(dir, `${id}.json`), JSON.stringify(info));
  return info;
}

function backupList(): BackupInfo[] {
  const dir = join(dataDir(), 'backups');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        return JSON.parse(readFileSync(join(dir, f), 'utf8')) as BackupInfo;
      } catch {
        return null;
      }
    })
    .filter((x): x is BackupInfo => !!x && ID_RE.test(x.id) && existsSync(join(dir, `${x.id}.winxbackup`)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function checkId(id: unknown): string {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error('invalid_id');
  return id;
}

/** Before a new application version touches the database, keep a copy of it. */
function backupBeforeUpdate() {
  const dir = dataDir();
  const marker = join(dir, 'app-version.txt');
  const db = join(dir, DB_FILE);
  const prev = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : null;
  if (prev !== app.getVersion()) {
    if (prev && existsSync(db)) backupCreate(readFileSync(db), `auto:before-update`);
    writeFileSync(marker, app.getVersion());
  }
}

// ------------------------------------------------------------------ IPC

function registerIpc() {
  const bytesOf = (b: unknown): Uint8Array => {
    if (!(b instanceof Uint8Array)) throw new Error('invalid_bytes');
    return b;
  };
  ipcMain.handle('db:load', () => {
    const f = join(dataDir(), DB_FILE);
    return existsSync(f) ? new Uint8Array(readFileSync(f)) : null;
  });
  ipcMain.handle('db:save', (_e, b) => writeAtomic(join(dataDir(), DB_FILE), bytesOf(b)));
  ipcMain.handle('backup:create', (_e, b, label) => backupCreate(bytesOf(b), String(label ?? '')));
  ipcMain.handle('backup:list', () => backupList());
  ipcMain.handle('backup:read', (_e, id) => {
    const f = join(dataDir(), 'backups', `${checkId(id)}.winxbackup`);
    return existsSync(f) ? new Uint8Array(readFileSync(f)) : null;
  });
  ipcMain.handle('backup:delete', (_e, id) => {
    const base = join(dataDir(), 'backups', checkId(id));
    rmSync(`${base}.winxbackup`, { force: true });
    rmSync(`${base}.json`, { force: true });
  });
  ipcMain.handle('data:dir', () => dataDir());
  ipcMain.handle('data:open', () => shell.openPath(dataDir()));
  ipcMain.handle('file:save', async (e, name, b, filters) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const safeName = basename(String(name ?? 'file')).replace(/[<>:"/\\|?*]/g, '_');
    const ext = extname(safeName).slice(1);
    const r = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), safeName), filters: Array.isArray(filters) ? filters : ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
    if (r.canceled || !r.filePath) return null;
    writeFileSync(r.filePath, bytesOf(b));
    return r.filePath;
  });
  ipcMain.handle('file:open', async (e, filters) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: Array.isArray(filters) ? filters : [] });
    if (r.canceled || !r.filePaths[0]) return null;
    const p = r.filePaths[0];
    if (statSync(p).size > 200 * 1024 * 1024) throw new Error('file_too_large');
    return { name: basename(p), bytes: new Uint8Array(readFileSync(p)) };
  });
}

// ------------------------------------------------------------------ app:// protocol

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function registerProtocol() {
  const root = resolve(__dirname, '..', 'dist');
  protocol.handle(SCHEME, async (req) => {
    const url = new URL(req.url);
    if (url.host !== HOST) return new Response('not found', { status: 404 });
    const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = normalize(join(root, rel));
    if (file !== root && !file.startsWith(root + sep)) return new Response('forbidden', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).href).catch(() => null);
    if (!res || !res.ok) return new Response('not found', { status: 404 });
    const headers = new Headers(res.headers);
    headers.set('Content-Security-Policy', CSP);
    headers.set('X-Content-Type-Options', 'nosniff');
    if (file.endsWith('.wasm')) headers.set('Content-Type', 'application/wasm');
    return new Response(res.body, { status: 200, headers });
  });
}

// ------------------------------------------------------------------ window

let win: BrowserWindow | null = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: 'WINX Estimator Pro',
    icon: join(__dirname, '..', 'build', 'icon.png'),
    backgroundColor: '#f3f7f7',
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win?.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(`${SCHEME}://${HOST}/`)) e.preventDefault();
  });
  // Flush pending saves before closing: the renderer saves on visibility change / beforeunload.
  void win.loadURL(`${SCHEME}://${HOST}/index.html`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { label: 'ملف', submenu: [{ role: 'quit', label: 'خروج' }] },
        { label: 'تحرير', submenu: [{ role: 'undo', label: 'تراجع' }, { role: 'redo', label: 'إعادة' }, { type: 'separator' }, { role: 'cut', label: 'قص' }, { role: 'copy', label: 'نسخ' }, { role: 'paste', label: 'لصق' }, { role: 'selectAll', label: 'تحديد الكل' }] },
        { label: 'عرض', submenu: [{ role: 'reload', label: 'إعادة تحميل' }, { role: 'zoomIn', label: 'تكبير' }, { role: 'zoomOut', label: 'تصغير' }, { role: 'resetZoom', label: 'الحجم الأصلي' }, { role: 'togglefullscreen', label: 'ملء الشاشة' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }])] },
      ]),
    );
    backupBeforeUpdate();
    registerIpc();
    registerProtocol();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
