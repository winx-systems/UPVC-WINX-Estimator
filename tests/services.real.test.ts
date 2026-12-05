// End-to-end catalog onboarding with the real AKSA price lists:
// stage -> owner review (bulk confirmations, corrections) -> atomic approval ->
// price-only scenario (spec T54) -> re-upload idempotency, price versions, undo (T55).
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { WinxDb } from '../src/data/db';
import { MemoryAdapter } from '../src/data/storage';
import { seedDatabase } from '../src/data/seed';
import { approveBatch, batchSummary, editRows, previewRowEdits, rowIssues, setRowDecision, stageDocument, undoBatchApproval, type StageResult } from '../src/services/imports';
import { brandReadiness, catalogRows, priceHistory } from '../src/services/catalog';
import { estimateProject, newLine, newProject, priceScenario, saveEstimate } from '../src/services/estimates';
import { matchKey } from '../src/domain/text';
import type { Material } from '../src/domain/types';

const ROOT = path.resolve(__dirname, '..');
const DOCS = path.join(ROOT, 'UPVC Pannels & accessories Price List');
const KRAFT_PDF = path.join(DOCS, 'قائمة أسعار قطاعات كرافت ( تحديث 20-11-2026 ).pdf');
const KOMPEN_PDF = path.join(DOCS, 'قائمة أسعار قطاعات كومبن( تحديث 24-10-2026 ).pdf');
const KRAFT_CSV = path.join(ROOT, 'KRAFT_LINE_Catalog_2026-11-20.csv');
const have = [KRAFT_PDF, KOMPEN_PDF, KRAFT_CSV].every((f) => fs.existsSync(f));
const read = (f: string) => new Uint8Array(fs.readFileSync(f));

describe.skipIf(!have)('real catalog onboarding', () => {
  let db: WinxDb;
  let kraft: StageResult;
  let kompen: StageResult;

  beforeAll(async () => {
    db = await WinxDb.open(new MemoryAdapter(), { saveDelayMs: 5 });
    seedDatabase(db, '2026-12-01T00:00:00.000Z');
    // the KRAFT list does not print the supplier: the owner selects it in the wizard
    kraft = await stageDocument(db, path.basename(KRAFT_PDF), read(KRAFT_PDF), { supplierId: 'aksa', now: '2026-12-01T10:00:00.000Z' });
    kompen = await stageDocument(db, path.basename(KOMPEN_PDF), read(KOMPEN_PDF), { now: '2026-12-01T10:05:00.000Z' });
  });

  it('stages documents with detected identity; nothing is active before approval', () => {
    expect(kraft.batch.brandId).toBe('kraft-line');
    expect(kraft.batch.effectiveDate).toBe('2026-11-20');
    expect(kraft.rows).toHaveLength(90);
    expect(kompen.batch.brandId).toBe('kompen');
    expect(kompen.batch.supplierId).toBe('aksa');
    expect(db.materials.count()).toBe(0);
    expect(db.prices.count()).toBe(0);
    expect(db.documents.count()).toBe(2);
    expect(db.getDocumentFile(kraft.batch.documentId!)!.byteLength).toBe(read(KRAFT_PDF).byteLength);
  });

  it('T55: re-uploading the same file is idempotent (same batch, no duplicate rows)', async () => {
    const again = await stageDocument(db, 'renamed.pdf', read(KRAFT_PDF));
    expect(again.duplicateOf?.id).toBe(kraft.batch.id);
    expect(db.importBatches.count()).toBe(2);
    expect(db.importRows.count({ batch_id: kraft.batch.id })).toBe(90);
  });

  it('approval is blocked row-by-row until the owner resolves inferred lengths, unknown units and suspect codes', () => {
    setRowDecision(db, kraft.rows.map((r) => r.id), 'ACCEPT');
    const rep = approveBatch(db, kraft.batch.id, { now: '2026-12-01T11:00:00.000Z' });
    expect(rep.approved).toBe(0);
    expect(rep.skippedWithIssues).toHaveLength(90);
    const kinds = new Set(rep.skippedWithIssues.flatMap((s) => s.issues));
    expect([...kinds].sort()).toEqual(['code_unconfirmed', 'stock_length_unconfirmed', 'unit_unknown'].sort());
    expect(db.materials.count()).toBe(0); // nothing half-applied
  });

  it('T52/T53: bulk confirmations show a before/after diff, then approval creates materials and price versions', () => {
    const rows = db.importRows.list({ batch_id: kraft.batch.id });
    const barRows = rows.filter((r) => r.candidate.pricePerBar);
    const prev = previewRowEdits(db, barRows.map((r) => r.id), { stockLengthConfirmed: true });
    expect(prev).toHaveLength(66);
    expect(prev[0].before.stockLengthStatus).toBe('inferred_from_price_ratio');
    expect(prev[0].after.stockLengthStatus).toBe('confirmed');
    expect(prev[0].after.price).toBeUndefined(); // printed price untouched
    editRows(db, barRows.map((r) => r.id), { stockLengthConfirmed: true });

    // page 7: unit unknown -> preview of a bulk unit decision, but here the owner rejects them (no conversion invented)
    const p7 = rows.filter((r) => r.candidate.page === 7);
    const unitPrev = previewRowEdits(db, p7.map((r) => r.id), { priceUnit: 'bar' });
    expect(unitPrev.every((p) => p.before.unit === 'unknown' && p.after.unit === 'bar')).toBe(true);
    setRowDecision(db, p7.map((r) => r.id), 'REJECT');

    // suspect code 41KL-S7 -> owner confirms KL-S741
    const suspect = rows.filter((r) => r.candidate.flags.includes('code_suspect'));
    editRows(db, suspect.map((r) => r.id), { code: 'KL-S741' });

    const rep = approveBatch(db, kraft.batch.id, { now: '2026-12-01T11:05:00.000Z' });
    expect(rep.skippedWithIssues).toEqual([]);
    expect(rep.approved).toBe(66);
    expect(rep.newPrices).toBe(66);
    expect(db.importBatches.get(kraft.batch.id)!.status).toBe('APPROVED');
    const kl = db.materials.list({ code: 'KL-S732' });
    expect(kl).toHaveLength(3); // one physical variant per colour
    const wood = kl.find((m) => m.colorGroup === 'wood')!;
    const pr = priceHistory(db, wood.id)[0];
    expect([pr.price, pr.unit, pr.referencePricePerM, pr.effectiveDate, pr.status]).toEqual(['1510.48', 'bar', '251.75', '2026-11-20', 'APPROVED']);
    expect(wood.stockLengthMm).toBe(6000);
    expect(wood.stockLengthStatus).toBe('confirmed');
    expect(pr.sourceRef?.page).toBe(4);
    // KL315: different products with the same printed code are never merged
    // (page 7 rows were rejected, so none exist) — and approving again changes nothing
    const again = approveBatch(db, kraft.batch.id);
    expect(again.alreadyApproved).toBe(66);
    expect(again.newPrices).toBe(0);
  });

  it('Kompen: stated 6 m needs no confirmation; ratio-inferred page 6 rows do', () => {
    const rows = db.importRows.list({ batch_id: kompen.batch.id });
    const unknown = rows.filter((r) => rowIssues(kompen.batch, r).includes('unit_unknown'));
    setRowDecision(db, unknown.map((r) => r.id), 'REJECT');
    const inferred = rows.filter((r) => r.candidate.stockLengthStatus === 'inferred_from_price_ratio');
    expect(inferred.length).toBe(9);
    editRows(db, inferred.map((r) => r.id), { stockLengthConfirmed: true });
    setRowDecision(db, rows.filter((r) => !unknown.includes(r)).map((r) => r.id), 'ACCEPT');
    const rep = approveBatch(db, kompen.batch.id, { now: '2026-12-01T11:10:00.000Z' });
    expect(rep.skippedWithIssues).toEqual([]);
    expect(rep.approved).toBe(rows.length - unknown.length);
    const s = batchSummary(db, kompen.batch.id);
    expect(s.approved + s.rejected).toBe(s.total);
  });

  it('readiness is honest: prices alone do not make a brand ready', () => {
    const r = brandReadiness(db, 'kraft-line', '2026-12-01');
    expect(r.priced).toBe(66);
    expect(r.level).toBe('prices_only');
    expect(r.messagesAr.join(' ')).toContain('قواعد التصنيع');
    expect(brandReadiness(db, 'premier').level).toBe('empty');
  });

  it('T54: price-only pilot reproduces the five matched subtotals from explicit inputs', () => {
    const asOf = '2026-12-01';
    const k = (code: string) => db.materials.list({ code }).find((m) => m.colorGroup === 'white_beige')!.id;
    const kp = (name: string) => {
      const list = db.materials.list().filter((m: Material) => m.brandId === 'kompen' && m.colorGroup === 'white_beige' && m.source?.page === 2 && matchKey(m.nameAr) === matchKey(name));
      expect(list, name).toHaveLength(1);
      return list[0].id;
    };
    const items = [
      { labelAr: 'حلق 3 مجرى بدون برور', qty: '87', materialIds: [kp('حلق جرار 3 مجرى بدون برور'), k('KL-S732')] },
      { labelAr: 'ضلفة جرار كبيرة', qty: '122', materialIds: [kp('ضلفة جرار كبيرة'), k('KL-S735')] },
      { labelAr: 'باكتة دبل', qty: '116', materialIds: [kp('باكتة دبل جرار'), k('KL-S737')] },
      { labelAr: 'ضلفة سلك كبيرة', qty: '61', materialIds: [kp('ضلفة سلك كبيرة'), k('KL-S739')] },
      { labelAr: 'طبة + سكينة', qty: '22', materialIds: [kp('طبة + سكينة كبيرة'), k('KL-S336')] },
    ];
    const r = priceScenario(db, items, 2, asOf);
    expect(r.alternatives.map((a) => a.subtotal)).toEqual(['403995.27', '244001.75']);
    expect(r.rows.map((x) => x.cells[1]!.subtotal)).toEqual(['82038.39', '109337.62', '18983.40', '27812.34', '5830.00']);
    expect(r.rows.map((x) => x.cells[0]!.subtotal)).toEqual(['133312.71', '186944.26', '27700.80', '43639.40', '12398.10']);
    expect(r.differences[1]).toEqual({ vsFirst: '159993.52', pctOfFirst: '39.60' });
    expect(r.purchaseAllowed).toBe(false);
    expect(r.productionAllowed).toBe(false);
  });

  it('a project on a brand with prices but DRAFT recipes is not presented as complete', () => {
    const p = newProject(db, { name: '195 م² — اختبار', mode: 'DETAILED' });
    p.lines = [newLine(p, { systemId: 'sys_kompen_sliding', widthMm: 1500, heightMm: 2000, qty: 65 })];
    const res = estimateProject(db, p, '2026-12-01');
    expect(res.modeledAreaM2).toBe('195');
    expect(['BLOCKED', 'INCOMPLETE']).toContain(res.gate);
    expect(res.totals.sellingNet).toBeNull();
    expect(res.productionAllowed).toBe(false);
  });

  it('T55: a later price list creates a new version; saved estimates keep their snapshot; undo restores', async () => {
    const m = db.materials.list({ code: 'KL-S732' }).find((x) => x.colorGroup === 'white_beige')!;
    const p = newProject(db, { name: 'snapshot' });
    const saved = saveEstimate(db, p, estimateProject(db, p, '2026-12-01'));
    const savedJson = JSON.stringify(db.estimates.get(saved.id));

    // owner-built correction file (CSV) for the same brand, dated later, with one changed price
    const csv = fs.readFileSync(KRAFT_CSV, 'utf8').replace(/2026-11-20/g, '2026-12-01').replace('KRAFT-20261120-P02-R02-C1,KRAFT LINE,AKSA EGYPT,2026-12-01,جرار,أبيض / بيج,kl-S732,KL-S732,حلق3 مجرى بدون بار,157.16,942.97', 'KRAFT-20261120-P02-R02-C1,KRAFT LINE,AKSA EGYPT,2026-12-01,جرار,أبيض / بيج,kl-S732,KL-S732,حلق3 مجرى بدون بار,160.00,960.00');
    const st = await stageDocument(db, 'kraft-update.csv', new TextEncoder().encode(csv), { brandId: 'kraft-line', supplierId: 'aksa', effectiveDate: '2026-12-01' });
    const row = st.rows.find((r) => r.candidate.code === 'KL-S732' && r.candidate.colorGroup === 'white_beige')!;
    expect(row.matchMaterialId).toBe(m.id);
    editRows(db, [row.id], { stockLengthConfirmed: true });
    const rep = approveBatch(db, st.batch.id, { rowIds: [row.id] });
    expect(rep.newPrices).toBe(1);
    expect(rep.createdMaterials).toBe(0);
    const hist = priceHistory(db, m.id);
    expect(hist.map((h) => h.price)).toEqual(['960', '942.97']);
    expect(hist[0].supersedesId).toBe(hist[1].id);
    expect(catalogRows(db, { search: 'KL-S732', asOf: '2026-12-02' }).find((r) => r.material.id === m.id)!.price!.price).toBe('960');
    expect(catalogRows(db, { search: 'KL-S732', asOf: '2026-11-25' }).find((r) => r.material.id === m.id)!.price!.price).toBe('942.97');
    expect(JSON.stringify(db.estimates.get(saved.id))).toBe(savedJson);

    undoBatchApproval(db, st.batch.id);
    expect(catalogRows(db, { search: 'KL-S732', asOf: '2026-12-02' }).find((r) => r.material.id === m.id)!.price!.price).toBe('942.97');
    expect(priceHistory(db, m.id)).toHaveLength(2); // archived, not deleted
    expect(db.materials.get(m.id)!.archived).toBe(false);
  });
});
