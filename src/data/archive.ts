// Backups (whole database) and portable project archives (HTML beta <-> desktop migration).
import { APP_DB_MAGIC, SCHEMA_VERSION, WinxDb, newId } from './db';
import { MemoryAdapter, type BackupInfo } from './storage';
import type { Brand, Material, PriceRecord, ProfileSystem, Project, Recipe, Supplier, ColorGroup } from '../domain/types';
import type { RoleMapping } from '../domain/catalog';
import type { EstimateRecord, QuoteRecord } from './records';

export const BACKUP_EXT = '.winxbackup';
export const PROJECT_EXT = '.winxproject';

/** Validate that bytes are a WINX database this app version can open. */
export async function inspectDatabaseBytes(bytes: Uint8Array): Promise<{ ok: true; schemaVersion: number; counts: Record<string, number> } | { ok: false; error: string }> {
  if (bytes.byteLength < 100 || new TextDecoder().decode(bytes.slice(0, 15)) !== 'SQLite format 3') return { ok: false, error: 'not_sqlite' };
  try {
    const d = await WinxDb.open(new MemoryAdapter(bytes));
    const counts = { brands: d.brands.count(), materials: d.materials.count(), prices: d.prices.count(), projects: d.projects.count() };
    const v = d.schemaVersion;
    d.raw.close();
    return { ok: true, schemaVersion: v, counts };
  } catch (e) {
    return { ok: false, error: String((e as Error).message ?? e) };
  }
}

/** Create a named backup of the current database through the storage adapter, pruning old automatic ones. */
export async function createBackup(db: WinxDb, label: string, keep = 20): Promise<BackupInfo> {
  await db.flush();
  const info = await db.storage.backup(db.exportBytes(), label);
  const all = await db.storage.listBackups();
  const autos = all.filter((b) => b.label.startsWith('auto:'));
  for (const old of autos.slice(keep)) await db.storage.deleteBackup(old.id);
  db.logAudit({ entity: 'database', entityId: info.id, action: 'backup', summary: label });
  return info;
}

/**
 * Replace the live database with `bytes` (a backup file or stored backup).
 * The current database is backed up first. Returns the newly opened database; the old handle is closed.
 */
export async function restoreDatabase(db: WinxDb, bytes: Uint8Array): Promise<WinxDb> {
  const chk = await inspectDatabaseBytes(bytes);
  if (!chk.ok) throw new Error(chk.error);
  await createBackup(db, 'auto:before-restore');
  const adapter = db.storage;
  await db.close();
  await adapter.save(bytes);
  return WinxDb.open(adapter, { onBeforeMigrate: async (b, from) => void (await adapter.backup(b, `auto:before-migration-v${from}`)) });
}

// ------------------------------------------------------------------ project archives

export interface ProjectArchive {
  format: 'winx-project';
  formatVersion: 1;
  appMagic: typeof APP_DB_MAGIC;
  schemaVersion: number;
  exportedAt: string;
  projects: Project[];
  estimates: EstimateRecord[];
  quotes: QuoteRecord[];
  /** Catalog entries referenced by the projects, so the archive opens on another computer. */
  catalog: { brands: Brand[]; suppliers: Supplier[]; colors: ColorGroup[]; systems: ProfileSystem[]; materials: Material[]; prices: PriceRecord[]; recipes: Recipe[]; roleMappings: RoleMapping[] };
}

export function exportProjects(db: WinxDb, projectIds: string[] | 'all', includeWholeCatalog = false): ProjectArchive {
  const projects = projectIds === 'all' ? db.projects.list() : projectIds.map((id) => db.projects.get(id)).filter((p): p is Project => !!p);
  const ids = new Set(projects.map((p) => p.id));
  const estimates = db.estimates.list().filter((e) => ids.has(e.projectId));
  const quotes = db.quotes.list().filter((q) => ids.has(q.projectId));
  const snap = db.catalogSnapshot();
  let catalog: ProjectArchive['catalog'];
  if (includeWholeCatalog) catalog = { ...snap };
  else {
    const sysIds = new Set<string>();
    const recIds = new Set<string>();
    const matIds = new Set<string>();
    for (const p of projects)
      for (const l of p.lines) {
        if (l.systemId) sysIds.add(l.systemId);
        if (l.recipeId) recIds.add(l.recipeId);
        for (const m of [...l.glazing.paneMaterialIds, l.glazing.readyMadeMaterialId, l.screen.meshMaterialId]) if (m) matIds.add(m);
      }
    for (const e of estimates) for (const ln of e.result.lines) if (ln.materialId) matIds.add(ln.materialId);
    for (const r of snap.recipes) if (r.systemId && sysIds.has(r.systemId)) recIds.add(r.id);
    const maps = snap.roleMappings.filter((m) => sysIds.has(m.systemId));
    for (const m of maps) matIds.add(m.materialId);
    for (const m of snap.materials) if (m.systemId && sysIds.has(m.systemId)) matIds.add(m.id);
    const materials = snap.materials.filter((m) => matIds.has(m.id));
    const brandIds = new Set([...snap.systems.filter((s) => sysIds.has(s.id)).map((s) => s.brandId), ...materials.map((m) => m.brandId).filter(Boolean)] as string[]);
    catalog = {
      brands: snap.brands.filter((b) => brandIds.has(b.id)),
      suppliers: snap.suppliers.filter((s) => materials.some((m) => m.supplierId === s.id)),
      colors: snap.colors,
      systems: snap.systems.filter((s) => sysIds.has(s.id)),
      materials,
      prices: snap.prices.filter((p) => matIds.has(p.materialId)),
      recipes: snap.recipes.filter((r) => recIds.has(r.id)),
      roleMappings: maps,
    };
  }
  return { format: 'winx-project', formatVersion: 1, appMagic: APP_DB_MAGIC, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), projects, estimates, quotes, catalog };
}

export interface ArchiveImportReport {
  projectsAdded: number;
  projectsRenamed: number;
  estimatesAdded: number;
  catalogAdded: Record<string, number>;
  catalogKept: Record<string, number>;
}

/** Import an archive. Existing catalog records are never overwritten; projects with clashing ids get new ids. */
export function importProjectArchive(db: WinxDb, archive: unknown): ArchiveImportReport {
  const a = archive as ProjectArchive;
  if (!a || a.format !== 'winx-project' || a.appMagic !== APP_DB_MAGIC) throw new Error('not_a_winx_project_archive');
  if (a.formatVersion > 1) throw new Error('archive_newer_than_app');
  const rep: ArchiveImportReport = { projectsAdded: 0, projectsRenamed: 0, estimatesAdded: 0, catalogAdded: {}, catalogKept: {} };
  db.tx(() => {
    const addAll = <T extends { id: string }>(name: string, list: T[] | undefined, repo: { get(id: string): T | null; put(o: T): T }) => {
      for (const o of list ?? []) {
        if (repo.get(o.id)) rep.catalogKept[name] = (rep.catalogKept[name] ?? 0) + 1;
        else {
          repo.put(o);
          rep.catalogAdded[name] = (rep.catalogAdded[name] ?? 0) + 1;
        }
      }
    };
    addAll('brands', a.catalog.brands, db.brands);
    addAll('suppliers', a.catalog.suppliers, db.suppliers);
    addAll('colors', a.catalog.colors, db.colors);
    addAll('systems', a.catalog.systems, db.systems);
    addAll('materials', a.catalog.materials, db.materials);
    addAll('prices', a.catalog.prices, db.prices);
    addAll('recipes', a.catalog.recipes, db.recipes);
    addAll('roleMappings', a.catalog.roleMappings, db.roleMappings);
    const idMap = new Map<string, string>();
    for (const p of a.projects) {
      let np = p;
      if (db.projects.get(p.id)) {
        np = { ...p, id: newId('prj'), name: `${p.name} (مستورد)` };
        rep.projectsRenamed++;
      }
      idMap.set(p.id, np.id);
      db.projects.put(np);
      rep.projectsAdded++;
    }
    const estMap = new Map<string, string>();
    for (const e of a.estimates) {
      const pid = idMap.get(e.projectId) ?? e.projectId;
      const ne = db.estimates.get(e.id) ? { ...e, id: newId('est'), projectId: pid } : { ...e, projectId: pid };
      estMap.set(e.id, ne.id);
      db.estimates.put(ne);
      rep.estimatesAdded++;
    }
    for (const q of a.quotes) {
      const nq = { ...q, id: db.quotes.get(q.id) ? newId('quo') : q.id, projectId: idMap.get(q.projectId) ?? q.projectId, estimateId: estMap.get(q.estimateId) ?? q.estimateId };
      db.quotes.put(nq);
    }
    db.logAudit({ entity: 'project', entityId: 'archive', action: 'import', summary: `استيراد ${rep.projectsAdded} مشروع` });
  });
  return rep;
}
