// Quick setup with the real price lists: after one owner action (plus a glass price), a sales user
// enters only area + system and gets a complete, PROVISIONAL bill of materials with prices.
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { WinxDb } from '../src/data/db';
import { MemoryAdapter } from '../src/data/storage';
import { seedDatabase } from '../src/data/seed';
import { approveBatch, editRows, rowIssues, setRowDecision, stageDocument } from '../src/services/imports';
import { estimateProject, lineDefaultsFor, newLine, newProject } from '../src/services/estimates';
import { applyQuickSetup, planQuickSetup } from '../src/services/quickSetup';
import { updateMaterial } from '../src/services/catalog';

const DOCS = path.join(__dirname, '..', 'UPVC Pannels & accessories Price List');
const have = fs.existsSync(DOCS) && fs.readdirSync(DOCS).filter((f) => f.endsWith('.pdf')).length >= 3;

describe.skipIf(!have)('quick setup with the real price lists', () => {
  let db: WinxDb;
  beforeAll(async () => {
    db = await WinxDb.open(new MemoryAdapter(), { saveDelayMs: 5 });
    seedDatabase(db, '2026-12-01T00:00:00.000Z');
    for (const f of fs.readdirSync(DOCS).filter((x) => x.endsWith('.pdf'))) {
      const { batch } = await stageDocument(db, f, new Uint8Array(fs.readFileSync(path.join(DOCS, f))), { supplierId: 'aksa' });
      const rows = db.importRows.list({ batch_id: batch.id });
      setRowDecision(db, rows.map((r) => r.id), 'ACCEPT');
      for (const r of rows) {
        const iss = rowIssues(batch, r);
        if (iss.includes('stock_length_unconfirmed')) editRows(db, [r.id], { stockLengthConfirmed: true });
        if (iss.includes('code_unconfirmed')) editRows(db, [r.id], { code: r.candidate.code ?? '' });
      }
      for (const r of db.importRows.list({ batch_id: batch.id })) if (rowIssues(db.importBatches.get(batch.id)!, r).length) setRowDecision(db, [r.id], 'REJECT');
      approveBatch(db, batch.id);
    }
  }, 120_000);

  const quote = (systemId: string, family: 'sliding' | 'casement') => {
    const p = newProject(db, { name: 'sales', mode: 'QUICK_AREA', quick: { requestedAreaM2: '100', averageWidthMm: 1500, averageHeightMm: 1500, rounding: 'CEILING' } });
    p.lines = [newLine(p, { ...lineDefaultsFor(db), systemId, family })];
    return estimateProject(db, p);
  };

  it('before the setup a sales estimate is incomplete', () => {
    expect(quote('sys_kompen_sliding', 'sliding').gate).toBe('INCOMPLETE');
  });

  it('plans only gaps, with evidence, and never touches owner values', () => {
    const steel = db.materials.list().find((m) => m.nameAr.includes('جميع الحديد بالكيلو'))!;
    updateMaterial(db, steel.id, { kgPerM: '1.35' }); // the owner's own value
    const plan = planQuickSetup(db, { glassChoice: 'single', glassPricePerM2: '450' });
    const mat = plan.actions.filter((a) => a.kind === 'material');
    expect(mat.some((a) => a.kind === 'material' && a.materialId === steel.id)).toBe(false);
    // mesh roll length inferred from the one roll whose name states it (150 cm × 20 m)
    const roll100 = mat.find((a) => a.kind === 'material' && a.itemAr.startsWith('لفة سلك فايبر') && a.itemAr.includes('100') && a.field === 'rollLengthMm');
    expect(roll100 && roll100.kind === 'material' && roll100.value).toBe('24000');
    const links = plan.actions.filter((a) => a.kind === 'link');
    expect(links.some((a) => a.kind === 'link' && a.systemId === 'sys_kompen_sliding' && a.role === 'screen_wheel' && a.itemAr === 'عجلة سلك جرار')).toBe(true);
    expect(plan.actions.some((a) => a.kind === 'glass')).toBe(true);
  });

  it('after the setup every system gives a complete PROVISIONAL estimate with assumptions listed', () => {
    const input = { glassChoice: 'single' as const, glassPricePerM2: '450' };
    const rep = applyQuickSetup(db, input, planQuickSetup(db, input));
    expect(rep.glassCreated).toBe(true);
    for (const [sys, fam] of [['sys_kompen_sliding', 'sliding'], ['sys_kraft-line_sliding', 'sliding'], ['sys_kompen_casement', 'casement'], ['sys_kraft-line_casement', 'casement']] as const) {
      const r = quote(sys, fam);
      const open = r.lines.filter((l) => l.status !== 'priced').map((l) => `${l.role}:${l.status}`);
      expect(open, sys).toEqual([]);
      expect(r.gate, sys).toBe('PROVISIONAL');
      expect(r.productionAllowed).toBe(false);
      expect(r.assumptions.some((a) => a.source === 'ESTIMATE_ASSUMPTION' && a.evidence?.includes('تجهيز سريع'))).toBe(true);
    }
    // the owner's steel weight was used, not the approximation
    const r = quote('sys_kompen_sliding', 'sliding');
    expect(r.lines.find((l) => l.role === 'steel_frame' || l.role === 'steel_sash')?.basis).toContain('1.35');
    // a second run has nothing left to do except the line defaults
    expect(planQuickSetup(db, input).actions.filter((a) => !(a.kind === 'setting' && a.key === 'lineDefaults'))).toEqual([]);
  });

  it('ready-made double glass: the owner gives its price per m² and new openings use it', () => {
    const input = { glassChoice: 'double_ready' as const, glassPricePerM2: '1200' };
    applyQuickSetup(db, input, planQuickSetup(db, input));
    const r = quote('sys_kompen_sliding', 'sliding');
    expect(r.gate).toBe('PROVISIONAL');
    const glass = r.lines.find((l) => l.role === 'glass_igu_ready')!;
    expect(glass.status).toBe('priced');
    expect(r.lines.some((l) => l.role.startsWith('igu_'))).toBe(false);
  });
});

