import { describe, expect, it } from 'vitest';
import { WinxDb, SCHEMA_VERSION, newId } from '../src/data/db';
import { MemoryAdapter } from '../src/data/storage';
import { seedDatabase, SEED_BRANDS } from '../src/data/seed';
import { createBackup, exportProjects, importProjectArchive, inspectDatabaseBytes, restoreDatabase } from '../src/data/archive';
import { project, line } from './fixtures';

const open = async (a = new MemoryAdapter()) => {
  const db = await WinxDb.open(a, { saveDelayMs: 5 });
  seedDatabase(db, '2026-12-01T00:00:00.000Z');
  return { db, a };
};

describe('database', () => {
  it('creates the schema, seeds idempotently and contains no prices', async () => {
    const { db } = await open();
    expect(db.schemaVersion).toBe(SCHEMA_VERSION);
    expect(db.brands.count()).toBe(5);
    expect(SEED_BRANDS.map((b) => b.nameEn)).toEqual(['KOMPEN', 'KRAFT LINE', 'PREMIER', 'MANAZEL', 'WINTEK']);
    expect(db.prices.count()).toBe(0); // prices come only from reviewed imports
    expect(db.materials.count()).toBe(0);
    const recipes = db.recipes.list();
    expect(recipes.length).toBeGreaterThan(0);
    expect(recipes.every((r) => r.status === 'DRAFT' && r.params.every((p) => p.value === null))).toBe(true);
    // owner edit survives re-seeding
    const k = db.brands.get('kompen')!;
    db.brands.put({ ...k, notes: 'owner note' });
    seedDatabase(db);
    expect(db.brands.get('kompen')!.notes).toBe('owner note');
    expect(db.brands.count()).toBe(5);
  });

  it('persists through the adapter and reopens', async () => {
    const { db, a } = await open();
    db.projects.put(project({ id: 'p1', name: 'مشروع ١' }));
    await db.flush();
    expect(a.saves).toBeGreaterThan(0);
    const db2 = await WinxDb.open(a);
    expect(db2.projects.get('p1')!.name).toBe('مشروع ١');
    expect(db2.brands.count()).toBe(5);
  });

  it('transactions roll back atomically', async () => {
    const { db } = await open();
    expect(() =>
      db.tx(() => {
        db.projects.put(project({ id: 'px' }));
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(db.projects.get('px')).toBeNull();
  });

  it('filters by indexed columns only (no SQL injection through keys)', async () => {
    const { db } = await open();
    expect(db.systems.list({ brand_id: 'kompen' }).length).toBe(3);
    expect(() => db.systems.list({ 'brand_id = 1 OR 1': 1 } as never)).toThrow('unknown_column');
    expect(db.systems.list({ brand_id: "kompen' OR '1'='1" })).toEqual([]);
  });

  it('rejects foreign files and newer databases', async () => {
    await expect(WinxDb.open(new MemoryAdapter(new TextEncoder().encode('hello')))).rejects.toThrow();
    const { db } = await open();
    db.raw.run(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
    await expect(WinxDb.open(new MemoryAdapter(db.exportBytes()))).rejects.toThrow('database_newer_than_app');
    expect((await inspectDatabaseBytes(new Uint8Array(200))).ok).toBe(false);
  });

  it('migrates an old database after taking an automatic backup', async () => {
    const { db } = await open();
    db.raw.run('PRAGMA user_version = 0'); // simulate a database from before the first migration bookkeeping
    const a = new MemoryAdapter(db.exportBytes());
    const backups: number[] = [];
    const db2 = await WinxDb.open(a, { onBeforeMigrate: (_b, from) => void backups.push(from) });
    expect(backups).toEqual([0]);
    expect(db2.schemaVersion).toBe(SCHEMA_VERSION);
    expect(db2.brands.count()).toBe(5); // data preserved
  });

  it('backup and restore round trip keeps a safety copy of the replaced data', async () => {
    const { db, a } = await open();
    db.projects.put(project({ id: 'keep' }));
    const bk = await createBackup(db, 'manual');
    db.projects.put(project({ id: 'later' }));
    const bytes = (await a.readBackup(bk.id))!;
    const db2 = await restoreDatabase(db, bytes);
    expect(db2.projects.get('keep')).not.toBeNull();
    expect(db2.projects.get('later')).toBeNull();
    const list = await a.listBackups();
    expect(list.some((b) => b.label === 'auto:before-restore')).toBe(true);
  });

  it('project archive moves a project between installations without overwriting catalog data', async () => {
    const { db } = await open();
    const p = project({ id: 'arch', name: 'فيلا', lines: [line({ systemId: 'sys_kompen_sliding' })] });
    db.projects.put(p);
    const archive = JSON.parse(JSON.stringify(exportProjects(db, ['arch'])));
    expect(archive.catalog.systems.map((s: { id: string }) => s.id)).toContain('sys_kompen_sliding');
    const { db: other } = await open();
    other.brands.put({ ...other.brands.get('kompen')!, notes: 'local' });
    const rep = importProjectArchive(other, archive);
    expect(rep.projectsAdded).toBe(1);
    expect(other.projects.get('arch')!.name).toBe('فيلا');
    expect(other.brands.get('kompen')!.notes).toBe('local');
    // importing again creates a renamed copy, never overwrites
    const rep2 = importProjectArchive(other, archive);
    expect(rep2.projectsRenamed).toBe(1);
    expect(other.projects.count()).toBe(2);
    expect(() => importProjectArchive(other, { format: 'x' })).toThrow('not_a_winx_project_archive');
  });

  it('ids are unique', () => {
    const s = new Set(Array.from({ length: 2000 }, () => newId('m')));
    expect(s.size).toBe(2000);
  });
});
