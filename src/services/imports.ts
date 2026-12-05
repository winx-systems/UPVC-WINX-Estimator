// Import staging -> owner review -> atomic approval into the catalog.
// Extraction never activates data. Approval creates price VERSIONS (old prices and
// quotes are kept), is idempotent by document hash + row key, and can be undone.
import { extractDocument, type Candidate, type ExtractionResult } from '../importer';
import type { ColorDef } from '../importer/table';
import { matchKey, normalizeCode } from '../domain/text';
import { D } from '../domain/money';
import type { Material, PriceRecord, Unit } from '../domain/types';
import { effectivePrice } from '../domain/catalog';
import { newId, type WinxDb } from '../data/db';
import type { CandidateEdits, ImportBatch, ImportRow, RowDecision } from '../data/records';
import { systemId as seedSystemId } from '../data/seed';

export interface StageOptions {
  brandId?: string | null;
  supplierId?: string | null;
  effectiveDate?: string | null;
  keepOriginalFile?: boolean;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  now?: string;
}

export interface StageResult {
  batch: ImportBatch;
  rows: ImportRow[];
  duplicateOf: ImportBatch | null;
  extraction: ExtractionResult | null;
}

export function colorDefs(db: WinxDb): ColorDef[] {
  return db.colors.list().map((c) => ({ id: c.id, aliases: [...c.aliases, c.nameAr, c.nameEn] }));
}

/** Extract a document and stage its rows for review. Re-uploading the same file returns the existing batch. */
export async function stageDocument(db: WinxDb, filename: string, bytes: Uint8Array, opt: StageOptions = {}): Promise<StageResult> {
  const now = opt.now ?? new Date().toISOString();
  const brands = db.brands.list().map((b) => ({ id: b.id, names: [b.nameAr, b.nameEn, ...b.aliases] }));
  const suppliers = db.suppliers.list().map((s) => ({ id: s.id, names: [s.nameAr, s.nameEn, ...s.aliases] }));
  const ex = await extractDocument(filename, bytes, { brands, suppliers, colors: colorDefs(db), signal: opt.signal, onProgress: opt.onProgress });
  const existing = db.importBatches.list({ sha256: ex.sha256 }).find((b) => b.status !== 'DISCARDED');
  if (existing) return { batch: existing, rows: db.importRows.list({ batch_id: existing.id }), duplicateOf: existing, extraction: ex };

  return db.tx(() => {
    const docId = newId('doc');
    db.documents.put({
      id: docId,
      originalFilename: filename,
      sha256: ex.sha256,
      mimeType: ex.fileKind === 'pdf' ? 'application/pdf' : ex.fileKind === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : ex.fileKind === 'csv' ? 'text/csv' : ex.fileKind === 'image' ? 'image/*' : 'application/octet-stream',
      sizeBytes: bytes.byteLength,
      kind: 'PRICE_LIST',
      supplierId: opt.supplierId ?? ex.identity.supplierId,
      brandId: opt.brandId ?? ex.identity.brandId,
      documentDate: opt.effectiveDate ?? ex.identity.date,
      pageCount: ex.stats.pages,
      notes: '',
      createdAt: now,
    });
    if (opt.keepOriginalFile !== false) db.putDocumentFile(docId, bytes);
    const batch: ImportBatch = {
      id: newId('imp'),
      documentId: docId,
      sha256: ex.sha256,
      filename,
      fileKind: ex.fileKind,
      brandId: opt.brandId !== undefined ? opt.brandId : ex.identity.brandId,
      supplierId: opt.supplierId !== undefined ? opt.supplierId : ex.identity.supplierId,
      effectiveDate: opt.effectiveDate ?? ex.identity.date,
      currency: ex.identity.currency,
      documentKind: ex.identity.kind,
      status: 'STAGED',
      stats: { ...ex.stats, pagesInfo: ex.pages },
      identityNotes: [...ex.identity.notesAr, ...(ex.identity.brandEvidence ? [`العلامة: ${ex.identity.brandEvidence}`] : []), ...(ex.identity.dateEvidence ? [`التاريخ: ${ex.identity.dateEvidence}`] : [])],
      errors: ex.errors,
      createdAt: now,
      approvedAt: null,
      notes: '',
    };
    db.importBatches.put(batch);
    const rows = ex.candidates.map((c) => {
      const row: ImportRow = { id: newId('row'), batchId: batch.id, key: c.key, candidate: c, decision: 'PENDING', edits: {}, matchMaterialId: null, matchReason: null, resultMaterialId: null, resultPriceId: null, updatedAt: now };
      const m = findMatch(db, batch, row);
      row.matchMaterialId = m?.material.id ?? null;
      row.matchReason = m?.reason ?? null;
      db.importRows.put(row);
      return row;
    });
    db.logAudit({ entity: 'import_batch', entityId: batch.id, action: 'import', summary: `${filename}: ${rows.length} صف مستخرج` });
    return { batch, rows, duplicateOf: null, extraction: ex };
  });
}

// ------------------------------------------------------------------ effective row values

export interface EffectiveRow {
  code: string | null;
  name: string;
  category: Candidate['category'];
  role: string | null;
  colorGroup: string | null;
  unit: Unit;
  price: string | null;
  referencePricePerM: string | null;
  packSize: number | null;
  stockLengthMm: number | null;
  stockLengthStatus: Material['stockLengthStatus'];
  discountEligible: boolean | null;
  systemId: string | null;
  notes: string;
}

export function effectiveRow(db: WinxDb | null, batch: ImportBatch, row: ImportRow): EffectiveRow {
  const c = row.candidate;
  const e = row.edits;
  let unit: Unit;
  let price: string | null;
  let ref: string | null = null;
  if (c.pricePerBar) {
    unit = 'bar';
    price = c.pricePerBar;
    ref = c.pricePerM;
  } else if (c.pricePerM) {
    unit = 'm';
    price = c.pricePerM;
  } else {
    unit = c.priceUnit;
    price = c.priceOther;
  }
  if (e.priceUnit) unit = e.priceUnit;
  if (e.price !== undefined) price = e.price;
  let status = c.stockLengthStatus;
  const stock = e.stockLengthMm !== undefined ? e.stockLengthMm : c.stockLengthMm;
  if (e.stockLengthMm !== undefined || e.stockLengthConfirmed) status = stock ? 'confirmed' : 'unknown';
  let sys: string | null = e.systemId !== undefined ? e.systemId : null;
  if (e.systemId === undefined && batch.brandId && c.systemFamily && db) {
    const id = seedSystemId(batch.brandId, c.systemFamily);
    sys = db.systems.get(id) ? id : (db.systems.list({ brand_id: batch.brandId }).find((s) => s.family === c.systemFamily)?.id ?? null);
  }
  return {
    code: e.code !== undefined ? (e.code ? normalizeCode(e.code) : null) : c.code,
    name: e.name ?? c.name,
    category: e.category ?? c.category,
    role: e.role !== undefined ? e.role : c.role,
    colorGroup: e.colorGroup !== undefined ? e.colorGroup : c.colorGroup,
    unit,
    price,
    referencePricePerM: ref,
    packSize: e.packSize !== undefined ? e.packSize : c.packSize,
    stockLengthMm: stock,
    stockLengthStatus: status,
    discountEligible: e.discountEligible !== undefined ? e.discountEligible : c.discountEligible,
    systemId: sys,
    notes: e.notes ?? c.notes,
  };
}

export type RowIssue = 'no_price' | 'unit_unknown' | 'stock_length_unconfirmed' | 'code_unconfirmed' | 'ambiguous_number' | 'pack_size_missing' | 'no_brand_for_profile';

export const ROW_ISSUE_AR: Record<RowIssue, string> = {
  no_price: 'لا يوجد سعر — أدخل السعر أو ارفض الصف.',
  unit_unknown: 'وحدة السعر غير معروفة — اختر الوحدة (عود/متر/كيلو/قطعة...).',
  stock_length_unconfirmed: 'طول العود مستنتج — أكّد الطول قبل الاعتماد.',
  code_unconfirmed: 'الكود المطبوع مشكوك فيه — أكّد الكود أو عدّله.',
  ambiguous_number: 'رقم السعر غير واضح — أدخل السعر يدوياً.',
  pack_size_missing: 'سعر عبوة بدون عدد القطع في العبوة.',
  no_brand_for_profile: 'قطاع بدون علامة تجارية — اختر العلامة للدفعة.',
};

/** Reasons that block approving a row (owner must resolve them in the review grid). */
export function rowIssues(batch: ImportBatch, row: ImportRow, eff = effectiveRow(null, batch, row)): RowIssue[] {
  const out: RowIssue[] = [];
  const c = row.candidate;
  if (!eff.price) out.push('no_price');
  if (c.flags.includes('ambiguous_number') && row.edits.price === undefined) out.push('ambiguous_number');
  if (eff.unit === 'unknown') out.push('unit_unknown');
  if (eff.unit === 'pack' && !eff.packSize) out.push('pack_size_missing');
  if (eff.unit === 'bar' && eff.stockLengthStatus !== 'confirmed' && eff.stockLengthStatus !== 'stated_in_document') out.push('stock_length_unconfirmed');
  if (c.flags.includes('code_suspect') && row.edits.code === undefined) out.push('code_unconfirmed');
  if ((eff.category === 'profile' || eff.category === 'reinforcement') && !batch.brandId && c.pricePerBar) out.push('no_brand_for_profile');
  return out;
}

/** Existing material this row should update: same brand, code, colour and name (never code alone). */
export function findMatch(db: WinxDb, batch: ImportBatch, row: ImportRow): { material: Material; reason: string } | null {
  const eff = effectiveRow(db, batch, row);
  const nk = matchKey(eff.name);
  const pool = eff.code ? db.materials.list({ code: eff.code }) : db.materials.list({ category: eff.category });
  const same = pool.filter((m) => !m.archived && m.brandId === batch.brandId && (m.colorGroup ?? null) === (eff.colorGroup ?? null) && matchKey(m.nameAr) === nk);
  const sup = same.filter((m) => !batch.supplierId || !m.supplierId || m.supplierId === batch.supplierId);
  if (sup.length === 1) return { material: sup[0], reason: eff.code ? 'code+name+color' : 'name+color' };
  return null;
}

// ------------------------------------------------------------------ owner actions

export function setRowDecision(db: WinxDb, rowIds: string[], decision: RowDecision) {
  db.tx(() => {
    for (const id of rowIds) {
      const r = db.importRows.get(id);
      if (r && !r.resultPriceId) db.importRows.put({ ...r, decision, updatedAt: new Date().toISOString() });
    }
  });
}

export interface EditPreview {
  rowId: string;
  name: string;
  before: Partial<EffectiveRow>;
  after: Partial<EffectiveRow>;
}

/** Before/after preview of applying the same edits to many rows (e.g. bulk unit confirmation). */
export function previewRowEdits(db: WinxDb, rowIds: string[], edits: CandidateEdits): EditPreview[] {
  const out: EditPreview[] = [];
  for (const id of rowIds) {
    const r = db.importRows.get(id);
    if (!r) continue;
    const batch = db.importBatches.get(r.batchId)!;
    const b = effectiveRow(db, batch, r);
    const a = effectiveRow(db, batch, { ...r, edits: { ...r.edits, ...edits } });
    const before: Partial<EffectiveRow> = {};
    const after: Partial<EffectiveRow> = {};
    for (const k of Object.keys(a) as (keyof EffectiveRow)[]) {
      if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
        (before as Record<string, unknown>)[k] = b[k];
        (after as Record<string, unknown>)[k] = a[k];
      }
    }
    out.push({ rowId: id, name: b.name, before, after });
  }
  return out;
}

export function editRows(db: WinxDb, rowIds: string[], edits: CandidateEdits) {
  db.tx(() => {
    for (const id of rowIds) {
      const r = db.importRows.get(id);
      if (!r || r.resultPriceId) continue;
      const batch = db.importBatches.get(r.batchId)!;
      const next: ImportRow = { ...r, edits: { ...r.edits, ...edits }, updatedAt: new Date().toISOString() };
      const m = findMatch(db, batch, next);
      next.matchMaterialId = m?.material.id ?? null;
      next.matchReason = m?.reason ?? null;
      db.importRows.put(next);
    }
  });
}

export function updateBatch(db: WinxDb, batchId: string, patch: Partial<Pick<ImportBatch, 'brandId' | 'supplierId' | 'effectiveDate' | 'currency' | 'notes'>>) {
  const b = db.importBatches.get(batchId);
  if (!b) throw new Error('batch_not_found');
  db.tx(() => {
    const nb = { ...b, ...patch };
    db.importBatches.put(nb);
    for (const r of db.importRows.list({ batch_id: batchId })) {
      if (r.resultPriceId) continue;
      const m = findMatch(db, nb, r);
      db.importRows.put({ ...r, matchMaterialId: m?.material.id ?? null, matchReason: m?.reason ?? null });
    }
  });
}

export interface ApproveReport {
  approved: number;
  createdMaterials: number;
  updatedMaterials: number;
  newPrices: number;
  unchangedPrices: number;
  skippedWithIssues: { rowId: string; key: string; issues: RowIssue[] }[];
  alreadyApproved: number;
}

/**
 * Approve all rows marked ACCEPT (or the given rows) atomically.
 * Rows with unresolved issues are skipped and reported, never half-applied.
 */
export function approveBatch(db: WinxDb, batchId: string, opt: { rowIds?: string[]; now?: string } = {}): ApproveReport {
  const now = opt.now ?? new Date().toISOString();
  const batch = db.importBatches.get(batchId);
  if (!batch) throw new Error('batch_not_found');
  if (batch.status === 'DISCARDED') throw new Error('batch_discarded');
  if (!batch.effectiveDate) throw new Error('effective_date_required');
  const effDate: string = batch.effectiveDate;
  const rep: ApproveReport = { approved: 0, createdMaterials: 0, updatedMaterials: 0, newPrices: 0, unchangedPrices: 0, skippedWithIssues: [], alreadyApproved: 0 };
  db.tx(() => {
    let priceListId = db.priceLists.list().find((pl) => pl.importBatchId === batch.id)?.id ?? null;
    const rows = db.importRows.list({ batch_id: batchId }).filter((r) => (opt.rowIds ? opt.rowIds.includes(r.id) : r.decision === 'ACCEPT'));
    const allPrices = db.prices.list();
    for (const r of rows) {
      if (r.resultMaterialId) {
        rep.alreadyApproved++;
        continue;
      }
      const eff = effectiveRow(db, batch, r);
      const issues = rowIssues(batch, r, eff);
      if (issues.length) {
        rep.skippedWithIssues.push({ rowId: r.id, key: r.key, issues });
        continue;
      }
      // material: update the matched one or create a new one
      const matchId = r.matchMaterialId ?? findMatch(db, batch, r)?.material.id ?? null;
      let mat = matchId ? db.materials.get(matchId) : null;
      const sourceRef = { documentId: batch.documentId, page: r.candidate.page, row: r.candidate.row, note: r.key };
      if (mat) {
        mat = {
          ...mat,
          saleUnit: eff.unit,
          packSize: eff.packSize ?? mat.packSize,
          stockLengthMm: eff.stockLengthMm ?? mat.stockLengthMm,
          stockLengthStatus: eff.stockLengthMm ? eff.stockLengthStatus : mat.stockLengthStatus,
          discountEligible: eff.discountEligible ?? mat.discountEligible,
          version: mat.version + 1,
          updatedAt: now,
        };
        db.materials.put(mat);
        rep.updatedMaterials++;
      } else {
        const brand = batch.brandId ? db.brands.get(batch.brandId) : null;
        const prefix = (brand?.nameEn ?? 'GEN').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'GEN';
        mat = {
          id: newId('mat'),
          sku: `${prefix}-${eff.code ?? 'X' + Math.abs(hash(eff.name)).toString(36).toUpperCase()}${eff.colorGroup ? '-' + eff.colorGroup.toUpperCase() : ''}`,
          code: eff.code,
          codeRaw: r.candidate.codeRaw,
          brandId: batch.brandId,
          systemId: eff.systemId,
          supplierId: batch.supplierId,
          nameAr: eff.name,
          nameEn: '',
          category: eff.category,
          role: eff.role,
          colorGroup: eff.colorGroup,
          saleUnit: eff.unit,
          packSize: eff.packSize,
          stockLengthMm: eff.stockLengthMm,
          stockLengthStatus: eff.stockLengthStatus,
          kgPerM: r.candidate.kgPerM,
          thicknessMm: null,
          rollWidthMm: null,
          rollLengthMm: null,
          discountEligible: eff.discountEligible,
          status: 'ESTIMATE_ONLY',
          archived: false,
          attrs: { ...(r.candidate.colorGroups.length > 1 ? { colorGroups: r.candidate.colorGroups } : {}), importFlags: r.candidate.flags, suggestedRole: r.candidate.role, createdByBatch: batch.id },
          source: sourceRef,
          notes: eff.notes,
          version: 1,
          createdAt: now,
          updatedAt: now,
        };
        db.materials.put(mat);
        rep.createdMaterials++;
      }
      // price version
      const cur = effectivePrice(allPrices, mat.id, '9999-12-31');
      let priceId: string;
      if (cur && cur.unit === eff.unit && D(cur.price).eq(eff.price!) && cur.effectiveDate <= effDate) {
        priceId = cur.id;
        rep.unchangedPrices++;
      } else {
        if (!priceListId) {
          priceListId = newId('pl');
          db.priceLists.put({ id: priceListId, supplierId: batch.supplierId, documentId: batch.documentId, importBatchId: batch.id, effectiveDate: effDate, currency: batch.currency, status: 'APPROVED', title: batch.filename, createdAt: now });
        }
        const pr: PriceRecord = {
          id: newId('prc'),
          materialId: mat.id,
          priceListId,
          unit: eff.unit,
          price: D(eff.price!).toFixed(),
          referencePricePerM: eff.referencePricePerM,
          currency: batch.currency,
          taxIncluded: null,
          effectiveDate: effDate,
          status: 'APPROVED',
          source: 'SUPPLIER_PRICE_LIST',
          sourceRef,
          note: row_note(r),
          supersedesId: cur?.id ?? null,
          createdAt: now,
        };
        db.prices.put(pr);
        allPrices.push(pr);
        priceId = pr.id;
        rep.newPrices++;
      }
      db.importRows.put({ ...r, decision: 'ACCEPT', resultMaterialId: mat.id, resultPriceId: priceId, matchMaterialId: matchId, updatedAt: now });
      rep.approved++;
    }
    const all = db.importRows.list({ batch_id: batchId });
    const open = all.filter((r) => r.decision !== 'REJECT' && !r.resultMaterialId).length;
    db.importBatches.put({ ...batch, status: open === 0 ? 'APPROVED' : rep.approved || batch.status === 'PARTIAL' ? 'PARTIAL' : batch.status, approvedAt: rep.approved ? now : batch.approvedAt });
    db.logAudit({ entity: 'import_batch', entityId: batch.id, action: 'approve', summary: `اعتماد ${rep.approved} صف (${rep.newPrices} سعر جديد، ${rep.createdMaterials} صنف جديد)` });
  });
  return rep;
}

function row_note(r: ImportRow): string {
  const ed = Object.keys(r.edits);
  return ed.length ? `تعديلات المراجعة: ${ed.join(', ')}` : '';
}

/**
 * Undo an approval: prices created by the batch are archived (previous versions become effective again),
 * materials created only by this batch are archived. Nothing is physically deleted.
 */
export function undoBatchApproval(db: WinxDb, batchId: string, now = new Date().toISOString()) {
  const batch = db.importBatches.get(batchId);
  if (!batch) throw new Error('batch_not_found');
  db.tx(() => {
    const pl = db.priceLists.list().filter((x) => x.importBatchId === batchId);
    const plIds = new Set(pl.map((x) => x.id));
    const created = db.prices.list().filter((p) => p.priceListId && plIds.has(p.priceListId));
    for (const p of created) db.prices.put({ ...p, status: 'ARCHIVED', note: `${p.note} | ألغي اعتماد الدفعة ${now}`.trim() });
    for (const x of pl) db.priceLists.put({ ...x, status: 'ARCHIVED' });
    for (const r of db.importRows.list({ batch_id: batchId })) {
      if (!r.resultMaterialId) continue;
      const m = db.materials.get(r.resultMaterialId);
      if (m && m.attrs?.createdByBatch === batchId) {
        const other = db.prices.list({ material_id: m.id }).some((p) => p.status === 'APPROVED');
        if (!other) db.materials.put({ ...m, archived: true, updatedAt: now });
      }
      db.importRows.put({ ...r, resultMaterialId: null, resultPriceId: null, updatedAt: now });
    }
    db.importBatches.put({ ...batch, status: 'STAGED', approvedAt: null });
    db.logAudit({ entity: 'import_batch', entityId: batchId, action: 'update', summary: 'إلغاء اعتماد دفعة الاستيراد' });
  });
}

export function discardBatch(db: WinxDb, batchId: string) {
  const b = db.importBatches.get(batchId);
  if (!b) return;
  if (b.status === 'APPROVED' || b.status === 'PARTIAL') throw new Error('undo_approval_first');
  db.importBatches.put({ ...b, status: 'DISCARDED' });
}

export interface BatchSummary {
  total: number;
  pending: number;
  accepted: number;
  rejected: number;
  approved: number;
  withIssues: number;
  matched: number;
  byFlag: Record<string, number>;
}

export function batchSummary(db: WinxDb, batchId: string): BatchSummary {
  const batch = db.importBatches.get(batchId)!;
  const rows = db.importRows.list({ batch_id: batchId });
  const byFlag: Record<string, number> = {};
  for (const r of rows) for (const f of r.candidate.flags) byFlag[f] = (byFlag[f] ?? 0) + 1;
  return {
    total: rows.length,
    pending: rows.filter((r) => r.decision === 'PENDING').length,
    accepted: rows.filter((r) => r.decision === 'ACCEPT').length,
    rejected: rows.filter((r) => r.decision === 'REJECT').length,
    approved: rows.filter((r) => r.resultMaterialId).length,
    withIssues: rows.filter((r) => r.decision !== 'REJECT' && !r.resultMaterialId && rowIssues(batch, r).length).length,
    matched: rows.filter((r) => r.matchMaterialId).length,
    byFlag,
  };
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}
