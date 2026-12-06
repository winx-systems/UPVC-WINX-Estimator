// The owner resolves "several catalog items match" / "no item linked" by choosing the item per system.
import { describe, expect, it } from 'vitest';
import { WinxDb } from '../src/data/db';
import { MemoryAdapter } from '../src/data/storage';
import { seedDatabase } from '../src/data/seed';
import { createMaterial, roleMappingFor, setPrice, setRoleMapping } from '../src/services/catalog';
import { estimateProject, newLine, newProject } from '../src/services/estimates';
import type { Project } from '../src/domain/types';

async function setup() {
  const db = await WinxDb.open(new MemoryAdapter());
  seedDatabase(db, '2026-12-01T00:00:00.000Z');
  const a = createMaterial(db, { nameAr: 'مسمار تركيب محارة 8 سم', category: 'hardware', role: 'fixing_screw', saleUnit: 'piece' });
  const b = createMaterial(db, { nameAr: 'مسمار تركيب محارة 10 سم', category: 'hardware', role: 'fixing_screw', saleUnit: 'piece' });
  setPrice(db, a.id, { price: '1.90', unit: 'piece', effectiveDate: '2026-11-20' });
  setPrice(db, b.id, { price: '2.40', unit: 'piece', effectiveDate: '2026-11-20' });
  const rec = db.recipes.get('rcp_kompen_sliding')!;
  const ov = Object.fromEntries(rec.params.filter((x) => x.suggested != null).map((x) => [x.name, { value: x.suggested!, source: 'ESTIMATE_ASSUMPTION' as const, note: '' }]));
  const p0 = newProject(db, { name: 'links', mode: 'DETAILED' });
  const p: Project = { ...p0, paramOverrides: { [rec.id]: ov }, lines: [newLine(p0, { systemId: 'sys_kompen_sliding', colorGroup: 'white_beige', widthMm: 1500, heightMm: 2000, qty: 2 })] };
  return { db, a, b, p };
}
const screwLine = (db: WinxDb, p: Project) => estimateProject(db, p, '2026-12-01').lines.find((l) => l.role === 'fixing_screw')!;

describe('role → item links', () => {
  it('two matching items are reported as ambiguous, never picked silently', async () => {
    const { db, p } = await setup();
    const l = screwLine(db, p);
    expect(l.status).toBe('ambiguous');
    expect(l.netCost).toBeNull();
  });

  it('the owner’s choice is used for that system and can be removed again', async () => {
    const { db, b, p } = await setup();
    setRoleMapping(db, { systemId: 'sys_kompen_sliding', role: 'fixing_screw', colorGroup: null, materialId: b.id });
    const l = screwLine(db, p);
    expect(l.status).toBe('priced');
    expect(l.materialId).toBe(b.id);
    expect(Number(l.unitPrice)).toBe(2.4);
    // other systems are unaffected
    expect(roleMappingFor(db, 'sys_kraft-line_sliding', 'fixing_screw', null)).toBeNull();
    // replacing keeps a single mapping; null removes it
    setRoleMapping(db, { systemId: 'sys_kompen_sliding', role: 'fixing_screw', colorGroup: null, materialId: b.id });
    expect(db.roleMappings.list({ system_id: 'sys_kompen_sliding' })).toHaveLength(1);
    setRoleMapping(db, { systemId: 'sys_kompen_sliding', role: 'fixing_screw', colorGroup: null, materialId: null });
    expect(screwLine(db, p).status).toBe('ambiguous');
  });

  it('rejects unknown systems or items', async () => {
    const { db, a } = await setup();
    expect(() => setRoleMapping(db, { systemId: 'nope', role: 'fixing_screw', colorGroup: null, materialId: a.id })).toThrow('not_found');
    expect(() => setRoleMapping(db, { systemId: 'sys_kompen_sliding', role: 'fixing_screw', colorGroup: null, materialId: 'nope' })).toThrow('not_found');
  });
});
