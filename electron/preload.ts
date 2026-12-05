// Narrow, typed bridge between the sandboxed renderer and the main process.
// Exposes only the database/backup/file operations listed in DesktopBridge (src/data/storage.ts).
import { contextBridge, ipcRenderer } from 'electron';

type Filters = { name: string; extensions: string[] }[];

contextBridge.exposeInMainWorld('winxDesktop', {
  version: process.env.npm_package_version ?? '',
  platform: process.platform,
  dbLoad: () => ipcRenderer.invoke('db:load'),
  dbSave: (bytes: Uint8Array) => ipcRenderer.invoke('db:save', bytes),
  backupCreate: (bytes: Uint8Array, label: string) => ipcRenderer.invoke('backup:create', bytes, label),
  backupList: () => ipcRenderer.invoke('backup:list'),
  backupRead: (id: string) => ipcRenderer.invoke('backup:read', id),
  backupDelete: (id: string) => ipcRenderer.invoke('backup:delete', id),
  dataDir: () => ipcRenderer.invoke('data:dir'),
  openDataDir: () => ipcRenderer.invoke('data:open'),
  saveFile: (name: string, bytes: Uint8Array, filters?: Filters) => ipcRenderer.invoke('file:save', name, bytes, filters),
  openFile: (filters?: Filters) => ipcRenderer.invoke('file:open', filters),
});
