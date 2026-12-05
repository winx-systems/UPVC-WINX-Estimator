// WINX local database: SQLite (sql.js) with versioned migrations.
// Every entity is stored as a JSON document plus real, indexed columns used
// for filtering. The whole DB is persisted through a StorageAdapter
// (IndexedDB in the HTML beta, a file in the desktop app, memory in tests).
import type { Database, SqlValue } from 'sql.js';
import { loadSqlJs } from './sqlite';
import type { StorageAdapter } from './storage';
import type { Brand, ColorGroup, Material, PriceList, PriceRecord, ProfileSystem, Project, Recipe, Supplier, DocumentRecord } from '../domain/types';
import type { CatalogSnapshot, RoleMapping } from '../domain/catalog';
import type { AppSettings, AuditEvent, EstimateRecord, ImportBatch, ImportRow, QuoteRecord } from './records';

export const APP_DB_MAGIC = 'WINX-ESTIMATOR-PRO';

type Cols<T> = Record<string, (o: T) => SqlValue>;
interface TableDef<T> {
  name: string;
  cols: Cols<T>;
  indexes?: string[][];
  unique?: string[][];
}

const b = (v: boolean | null | undefined) => (v ? 1 : 0);

export const TABLES = {
  brands: { name: 'brands', cols: { name_ar: (o: Brand) => o.nameAr, status: (o: Brand) => o.status } } as TableDef<Brand>,
  suppliers: { name: 'suppliers', cols: { name_ar: (o: Supplier) => o.nameAr } } as TableDef<Supplier>,
  colors: { name: 'color_groups', cols: { name_ar: (o: ColorGroup) => o.nameAr } } as TableDef<ColorGroup>,
  systems: { name: 'systems', cols: { brand_id: (o: ProfileSystem) => o.brandId, status: (o: ProfileSystem) => o.status }, indexes: [['brand_id']] } as TableDef<ProfileSystem>,
  materials: {
    name: 'materials',
    cols: {
      brand_id: (o: Material) => o.brandId,
      system_id: (o: Material) => o.systemId,
      supplier_id: (o: Material) => o.supplierId,
      code: (o: Material) => o.code,
      category: (o: Material) => o.category,
      role: (o: Material) => o.role,
      color_group: (o: Material) => o.colorGroup,
      archived: (o: Material) => b(o.archived),
      name_ar: (o: Material) => o.nameAr,
    },
    indexes: [['brand_id'], ['system_id'], ['code'], ['role'], ['category']],
  } as TableDef<Material>,
  prices: {
    name: 'prices',
    cols: { material_id: (o: PriceRecord) => o.materialId, status: (o: PriceRecord) => o.status, effective_date: (o: PriceRecord) => o.effectiveDate, price_list_id: (o: PriceRecord) => o.priceListId },
    indexes: [['material_id'], ['price_list_id']],
  } as TableDef<PriceRecord>,
  priceLists: { name: 'price_lists', cols: { supplier_id: (o: PriceList) => o.supplierId, effective_date: (o: PriceList) => o.effectiveDate } } as TableDef<PriceList>,
  documents: { name: 'documents', cols: { sha256: (o: DocumentRecord) => o.sha256 }, indexes: [['sha256']] } as TableDef<DocumentRecord>,
  importBatches: { name: 'import_batches', cols: { sha256: (o: ImportBatch) => o.sha256, status: (o: ImportBatch) => o.status, created_at: (o: ImportBatch) => o.createdAt }, indexes: [['sha256']] } as TableDef<ImportBatch>,
  importRows: { name: 'import_rows', cols: { batch_id: (o: ImportRow) => o.batchId, key: (o: ImportRow) => o.key }, unique: [['batch_id', 'key']] } as TableDef<ImportRow>,
  roleMappings: { name: 'role_mappings', cols: { system_id: (o: RoleMapping) => o.systemId, role: (o: RoleMapping) => o.role }, indexes: [['system_id']] } as TableDef<RoleMapping>,
  recipes: { name: 'recipes', cols: { system_id: (o: Recipe) => o.systemId, key: (o: Recipe) => o.key, status: (o: Recipe) => o.status }, indexes: [['system_id']] } as TableDef<Recipe>,
  projects: { name: 'projects', cols: { status: (o: Project) => o.status, updated_at: (o: Project) => o.updatedAt, is_test: (o: Project) => b(o.isTestOnly) } } as TableDef<Project>,
  estimates: { name: 'estimates', cols: { project_id: (o: EstimateRecord) => o.projectId, revision: (o: EstimateRecord) => o.revision }, indexes: [['project_id']] } as TableDef<EstimateRecord>,
  quotes: { name: 'quotes', cols: { project_id: (o: QuoteRecord) => o.projectId }, indexes: [['project_id']] } as TableDef<QuoteRecord>,
  audit: { name: 'audit_events', cols: { at: (o: AuditEvent) => o.at, entity: (o: AuditEvent) => o.entity, entity_id: (o: AuditEvent) => o.entityId }, indexes: [['entity', 'entity_id']] } as TableDef<AuditEvent>,
};

function createTableSql(t: TableDef<unknown>): string[] {
  const cols = Object.keys(t.cols).map((c) => `${c}`);
  const out = [`CREATE TABLE IF NOT EXISTS ${t.name} (id TEXT PRIMARY KEY, ${cols.join(', ')}${cols.length ? ', ' : ''}data TEXT NOT NULL)`];
  for (const ix of t.indexes ?? []) out.push(`CREATE INDEX IF NOT EXISTS ix_${t.name}_${ix.join('_')} ON ${t.name}(${ix.join(', ')})`);
  for (const ux of t.unique ?? []) out.push(`CREATE UNIQUE INDEX IF NOT EXISTS ux_${t.name}_${ux.join('_')} ON ${t.name}(${ux.join(', ')})`);
  return out;
}

/** Ordered schema migrations. Never edit a released migration: append a new one. */
export const MIGRATIONS: { version: number; name: string; up: (db: Database) => void }[] = [
  {
    version: 1,
    name: 'initial schema',
    up: (db) => {
      for (const t of Object.values(TABLES)) for (const s of createTableSql(t as TableDef<unknown>)) db.run(s);
      db.run('CREATE TABLE IF NOT EXISTS document_files (id TEXT PRIMARY KEY, bytes BLOB NOT NULL)');
      db.run('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, data TEXT NOT NULL)');
      db.run('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
      db.run(`INSERT OR REPLACE INTO meta(key, value) VALUES ('magic', '${APP_DB_MAGIC}')`);
    },
  },
];
export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export class Repo<T extends { id: string }> {
  constructor(
    private readonly owner: WinxDb,
    readonly def: TableDef<T>,
  ) {}
  private get db() {
    return this.owner.raw;
  }
  get(id: string): T | null {
    const st = this.db.prepare(`SELECT data FROM ${this.def.name} WHERE id = ?`);
    try {
      st.bind([id]);
      return st.step() ? (JSON.parse(st.get()[0] as string) as T) : null;
    } finally {
      st.free();
    }
  }
  /** List rows; `where` keys must be indexed column names (values compared with =, null with IS NULL). */
  list(where: Record<string, SqlValue> = {}, orderBy?: string): T[] {
    const keys = Object.keys(where);
    for (const k of keys) if (!(k in this.def.cols)) throw new Error(`unknown_column:${k}`);
    if (orderBy && !(orderBy.replace(/ DESC$/, '') in this.def.cols)) throw new Error(`unknown_column:${orderBy}`);
    const clause = keys.length ? ' WHERE ' + keys.map((k) => (where[k] === null ? `${k} IS NULL` : `${k} = ?`)).join(' AND ') : '';
    const st = this.db.prepare(`SELECT data FROM ${this.def.name}${clause}${orderBy ? ` ORDER BY ${orderBy}` : ''}`);
    const out: T[] = [];
    try {
      st.bind(keys.filter((k) => where[k] !== null).map((k) => where[k]));
      while (st.step()) out.push(JSON.parse(st.get()[0] as string) as T);
    } finally {
      st.free();
    }
    return out;
  }
  count(where: Record<string, SqlValue> = {}): number {
    const keys = Object.keys(where);
    for (const k of keys) if (!(k in this.def.cols)) throw new Error(`unknown_column:${k}`);
    const clause = keys.length ? ' WHERE ' + keys.map((k) => (where[k] === null ? `${k} IS NULL` : `${k} = ?`)).join(' AND ') : '';
    const r = this.db.exec(`SELECT COUNT(*) FROM ${this.def.name}${clause}`, keys.filter((k) => where[k] !== null).map((k) => where[k]));
    return Number(r[0]?.values[0][0] ?? 0);
  }
  put(o: T): T {
    const cols = Object.keys(this.def.cols);
    const vals = cols.map((c) => {
      const v = this.def.cols[c](o);
      return v === undefined ? null : v;
    });
    this.db.run(`INSERT OR REPLACE INTO ${this.def.name} (id, ${cols.join(', ')}${cols.length ? ', ' : ''}data) VALUES (?, ${cols.map(() => '?').join(', ')}${cols.length ? ', ' : ''}?)`, [o.id, ...vals, JSON.stringify(o)]);
    this.owner.markDirty();
    return o;
  }
  putMany(list: T[]) {
    this.owner.tx(() => list.forEach((o) => this.put(o)));
  }
  /** Physical delete: only used for staging data and test cleanup; catalog entities are archived. */
  delete(id: string) {
    this.db.run(`DELETE FROM ${this.def.name} WHERE id = ?`, [id]);
    this.owner.markDirty();
  }
}

export interface OpenOptions {
  /** Called before an existing database is migrated, with its bytes (automatic safety backup). */
  onBeforeMigrate?: (bytes: Uint8Array, fromVersion: number) => Promise<void> | void;
  saveDelayMs?: number;
}

export class WinxDb {
  raw!: Database;
  private adapter!: StorageAdapter;
  private txDepth = 0;
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saveDelay = 400;
  private listeners = new Set<() => void>();
  private savingP: Promise<void> | null = null;
  readonly brands = new Repo<Brand>(this, TABLES.brands);
  readonly suppliers = new Repo<Supplier>(this, TABLES.suppliers);
  readonly colors = new Repo<ColorGroup>(this, TABLES.colors);
  readonly systems = new Repo<ProfileSystem>(this, TABLES.systems);
  readonly materials = new Repo<Material>(this, TABLES.materials);
  readonly prices = new Repo<PriceRecord>(this, TABLES.prices);
  readonly priceLists = new Repo<PriceList>(this, TABLES.priceLists);
  readonly documents = new Repo<DocumentRecord>(this, TABLES.documents);
  readonly importBatches = new Repo<ImportBatch>(this, TABLES.importBatches);
  readonly importRows = new Repo<ImportRow>(this, TABLES.importRows);
  readonly roleMappings = new Repo<RoleMapping>(this, TABLES.roleMappings);
  readonly recipes = new Repo<Recipe>(this, TABLES.recipes);
  readonly projects = new Repo<Project>(this, TABLES.projects);
  readonly estimates = new Repo<EstimateRecord>(this, TABLES.estimates);
  readonly quotes = new Repo<QuoteRecord>(this, TABLES.quotes);
  readonly audit = new Repo<AuditEvent>(this, TABLES.audit);

  static async open(adapter: StorageAdapter, opt: OpenOptions = {}): Promise<WinxDb> {
    const SQL = await loadSqlJs();
    const d = new WinxDb();
    d.adapter = adapter;
    d.saveDelay = opt.saveDelayMs ?? 400;
    const bytes = await adapter.load();
    d.raw = bytes ? new SQL.Database(bytes) : new SQL.Database();
    if (bytes) {
      const magic = d.metaGet('magic');
      if (magic !== APP_DB_MAGIC) {
        d.raw.close();
        throw new Error('not_a_winx_database');
      }
    }
    const from = d.userVersion();
    if (from > SCHEMA_VERSION) {
      d.raw.close();
      throw new Error(`database_newer_than_app:${from}`);
    }
    if (from < SCHEMA_VERSION) {
      if (bytes && opt.onBeforeMigrate) await opt.onBeforeMigrate(bytes, from);
      d.migrate(from);
      await d.flush();
    }
    return d;
  }

  static async fromBytes(bytes: Uint8Array): Promise<WinxDb> {
    const { MemoryAdapter } = await import('./storage');
    return WinxDb.open(new MemoryAdapter(bytes));
  }

  private userVersion(): number {
    return Number(this.raw.exec('PRAGMA user_version')[0]?.values[0][0] ?? 0);
  }
  private migrate(from: number) {
    for (const m of MIGRATIONS.filter((x) => x.version > from)) {
      this.raw.run('BEGIN');
      try {
        m.up(this.raw);
        this.raw.run(`PRAGMA user_version = ${m.version}`);
        this.raw.run('COMMIT');
      } catch (e) {
        this.raw.run('ROLLBACK');
        throw e;
      }
    }
    this.dirty = true;
  }
  get schemaVersion() {
    return this.userVersion();
  }

  metaGet(key: string): string | null {
    try {
      const r = this.raw.exec('SELECT value FROM meta WHERE key = ?', [key]);
      return (r[0]?.values[0][0] as string | undefined) ?? null;
    } catch {
      return null;
    }
  }
  metaSet(key: string, value: string) {
    this.raw.run('INSERT OR REPLACE INTO meta(key, value) VALUES (?, ?)', [key, value]);
    this.markDirty();
  }

  getSetting<T>(key: string): T | null {
    const r = this.raw.exec('SELECT data FROM settings WHERE key = ?', [key]);
    const v = r[0]?.values[0][0] as string | undefined;
    return v ? (JSON.parse(v) as T) : null;
  }
  setSetting<T>(key: string, value: T) {
    this.raw.run('INSERT OR REPLACE INTO settings(key, data) VALUES (?, ?)', [key, JSON.stringify(value)]);
    this.markDirty();
  }
  get appSettings(): AppSettings | null {
    return this.getSetting<AppSettings>('app');
  }

  putDocumentFile(id: string, bytes: Uint8Array) {
    this.raw.run('INSERT OR REPLACE INTO document_files(id, bytes) VALUES (?, ?)', [id, bytes]);
    this.markDirty();
  }
  getDocumentFile(id: string): Uint8Array | null {
    const r = this.raw.exec('SELECT bytes FROM document_files WHERE id = ?', [id]);
    return (r[0]?.values[0][0] as Uint8Array | undefined) ?? null;
  }

  /** Run `fn` atomically. Nested calls join the outer transaction. */
  tx<R>(fn: () => R): R {
    if (this.txDepth > 0) {
      this.txDepth++;
      try {
        return fn();
      } finally {
        this.txDepth--;
      }
    }
    this.raw.run('BEGIN');
    this.txDepth = 1;
    try {
      const r = fn();
      this.raw.run('COMMIT');
      return r;
    } catch (e) {
      this.raw.run('ROLLBACK');
      throw e;
    } finally {
      this.txDepth = 0;
      this.markDirty();
    }
  }

  markDirty() {
    this.dirty = true;
    if (this.txDepth > 0) return;
    for (const l of this.listeners) l();
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.saveDelay);
  }
  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  exportBytes(): Uint8Array {
    return this.raw.export();
  }

  /** Persist now (waits for an in-flight save). */
  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.savingP) await this.savingP;
    if (!this.dirty) return;
    this.dirty = false;
    const bytes = this.exportBytes();
    this.savingP = this.adapter.save(bytes).finally(() => (this.savingP = null));
    await this.savingP;
  }

  get storage(): StorageAdapter {
    return this.adapter;
  }

  async close() {
    await this.flush();
    this.raw.close();
  }

  logAudit(e: Omit<AuditEvent, 'id' | 'at'> & { at?: string }) {
    this.audit.put({ id: newId('aud'), at: e.at ?? new Date().toISOString(), ...e } as AuditEvent);
  }

  catalogSnapshot(): CatalogSnapshot {
    return {
      brands: this.brands.list(),
      suppliers: this.suppliers.list(),
      systems: this.systems.list(),
      colors: this.colors.list(),
      materials: this.materials.list(),
      prices: this.prices.list(),
      recipes: this.recipes.list(),
      roleMappings: this.roleMappings.list(),
    };
  }
}

let counter = 0;
/** Sortable unique id: prefix + time + counter + random. */
export function newId(prefix: string): string {
  counter = (counter + 1) % 1679616;
  const rnd = globalThis.crypto?.getRandomValues ? [...globalThis.crypto.getRandomValues(new Uint8Array(4))].map((x) => x.toString(36).padStart(2, '0')).join('') : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36).padStart(4, '0')}${rnd}`;
}
