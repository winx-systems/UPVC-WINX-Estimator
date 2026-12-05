// Storage adapters: where the SQLite file lives.
//  - MemoryAdapter: tests and temporary sessions.
//  - IndexedDbAdapter: the HTML beta (browser profile storage, per origin/file path).
//  - ElectronAdapter: desktop app (file in the user's AppData folder, via the preload bridge).

export interface BackupInfo {
  id: string;
  label: string;
  createdAt: string;
  sizeBytes: number;
}

export interface StorageAdapter {
  readonly kind: 'memory' | 'indexeddb' | 'electron';
  load(): Promise<Uint8Array | null>;
  save(bytes: Uint8Array): Promise<void>;
  /** Keep a copy of the database (automatic before migrations, restores and bulk changes). */
  backup(bytes: Uint8Array, label: string): Promise<BackupInfo>;
  listBackups(): Promise<BackupInfo[]>;
  readBackup(id: string): Promise<Uint8Array | null>;
  deleteBackup(id: string): Promise<void>;
  /** Human-readable location, e.g. a file path. */
  describe(): string;
}

const stamp = () => new Date().toISOString();
const bid = () => `bk_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export class MemoryAdapter implements StorageAdapter {
  readonly kind = 'memory' as const;
  private bytes: Uint8Array | null;
  private backups = new Map<string, { info: BackupInfo; bytes: Uint8Array }>();
  saves = 0;
  constructor(initial: Uint8Array | null = null) {
    this.bytes = initial;
  }
  async load() {
    return this.bytes ? this.bytes.slice() : null;
  }
  async save(b: Uint8Array) {
    this.bytes = b.slice();
    this.saves++;
  }
  async backup(b: Uint8Array, label: string) {
    const info = { id: bid(), label, createdAt: stamp(), sizeBytes: b.byteLength };
    this.backups.set(info.id, { info, bytes: b.slice() });
    return info;
  }
  async listBackups() {
    return [...this.backups.values()].map((x) => x.info).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async readBackup(id: string) {
    return this.backups.get(id)?.bytes.slice() ?? null;
  }
  async deleteBackup(id: string) {
    this.backups.delete(id);
  }
  describe() {
    return 'memory';
  }
}

// ------------------------------------------------------------------ IndexedDB

function idbReq<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export class IndexedDbAdapter implements StorageAdapter {
  readonly kind = 'indexeddb' as const;
  private dbP: Promise<IDBDatabase> | null = null;
  constructor(private readonly name = 'winx-estimator-pro') {}
  private open(): Promise<IDBDatabase> {
    if (!this.dbP) {
      this.dbP = new Promise((res, rej) => {
        const r = indexedDB.open(this.name, 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
          if (!d.objectStoreNames.contains('backups')) d.createObjectStore('backups');
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return this.dbP;
  }
  private async store(name: 'files' | 'backups', mode: IDBTransactionMode) {
    const d = await this.open();
    return d.transaction(name, mode).objectStore(name);
  }
  async load() {
    const v = (await idbReq((await this.store('files', 'readonly')).get('main'))) as Uint8Array | undefined;
    return v ? new Uint8Array(v) : null;
  }
  async save(b: Uint8Array) {
    await idbReq((await this.store('files', 'readwrite')).put(b.slice(), 'main'));
  }
  async backup(b: Uint8Array, label: string) {
    const info = { id: bid(), label, createdAt: stamp(), sizeBytes: b.byteLength };
    await idbReq((await this.store('backups', 'readwrite')).put({ info, bytes: b.slice() }, info.id));
    return info;
  }
  async listBackups() {
    const all = (await idbReq((await this.store('backups', 'readonly')).getAll())) as { info: BackupInfo }[];
    return all.map((x) => x.info).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async readBackup(id: string) {
    const v = (await idbReq((await this.store('backups', 'readonly')).get(id))) as { bytes: Uint8Array } | undefined;
    return v ? new Uint8Array(v.bytes) : null;
  }
  async deleteBackup(id: string) {
    await idbReq((await this.store('backups', 'readwrite')).delete(id));
  }
  describe() {
    return 'browser storage (IndexedDB)';
  }
  /** Ask the browser not to evict our data under storage pressure. */
  static async requestPersistence(): Promise<boolean> {
    try {
      return (await navigator.storage?.persist?.()) ?? false;
    } catch {
      return false;
    }
  }
}

// ------------------------------------------------------------------ Electron

/** Bridge exposed by electron/preload.ts as window.winxDesktop. */
export interface DesktopBridge {
  version: string;
  platform: string;
  dbLoad(): Promise<Uint8Array | null>;
  dbSave(bytes: Uint8Array): Promise<void>;
  backupCreate(bytes: Uint8Array, label: string): Promise<BackupInfo>;
  backupList(): Promise<BackupInfo[]>;
  backupRead(id: string): Promise<Uint8Array | null>;
  backupDelete(id: string): Promise<void>;
  dataDir(): Promise<string>;
  openDataDir(): Promise<void>;
  saveFile(name: string, bytes: Uint8Array, filters?: { name: string; extensions: string[] }[]): Promise<string | null>;
  openFile(filters?: { name: string; extensions: string[] }[]): Promise<{ name: string; bytes: Uint8Array } | null>;
}

export function desktopBridge(): DesktopBridge | null {
  return (globalThis as unknown as { winxDesktop?: DesktopBridge }).winxDesktop ?? null;
}

export class ElectronAdapter implements StorageAdapter {
  readonly kind = 'electron' as const;
  private dir = '';
  constructor(private readonly bridge: DesktopBridge) {
    void bridge.dataDir().then((d) => (this.dir = d));
  }
  load() {
    return this.bridge.dbLoad();
  }
  save(b: Uint8Array) {
    return this.bridge.dbSave(b);
  }
  backup(b: Uint8Array, label: string) {
    return this.bridge.backupCreate(b, label);
  }
  listBackups() {
    return this.bridge.backupList();
  }
  readBackup(id: string) {
    return this.bridge.backupRead(id);
  }
  deleteBackup(id: string) {
    return this.bridge.backupDelete(id);
  }
  describe() {
    return this.dir || 'AppData';
  }
}

export function defaultAdapter(): StorageAdapter {
  const br = desktopBridge();
  if (br) return new ElectronAdapter(br);
  if (typeof indexedDB !== 'undefined') return new IndexedDbAdapter();
  return new MemoryAdapter();
}
