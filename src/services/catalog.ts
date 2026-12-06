// Owner-facing catalog operations: brands, systems, materials, prices (versioned),
// bulk price updates with preview, spreadsheet paste and brand readiness.
import { D, money } from '../domain/money';
import { effectivePrice, hasPendingPrice, type RoleMapping } from '../domain/catalog';
import { normalizeCode, matchKey } from '../domain/text';
import type { Brand, Material, PriceRecord, ProfileSystem, Recipe, SourceKind, Supplier, Unit } from '../domain/types';
import { newId, type WinxDb } from '../data/db';
import { instantiateTemplate, templateForFamily } from '../domain/recipeTemplates';

const nowIso = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

// ------------------------------------------------------------------ brands / suppliers / systems

export function createBrand(db: WinxDb, input: { nameAr: string; nameEn?: string; aliases?: string[]; notes?: string }, now = nowIso()): Brand {
  const nameAr = input.nameAr.trim();
  if (!nameAr) throw new Error('name_required');
  const dupe = db.brands.list().find((b) => [b.nameAr, b.nameEn, ...b.aliases].some((n) => matchKey(n) === matchKey(nameAr) || (input.nameEn && matchKey(n) === matchKey(input.nameEn))));
  if (dupe) throw new Error('brand_exists');
  const b: Brand = { id: newId('brd'), nameAr, nameEn: input.nameEn?.trim() ?? '', aliases: input.aliases ?? [], status: 'PLACEHOLDER', notes: input.notes ?? '', createdAt: now, updatedAt: now };
  db.brands.put(b);
  db.logAudit({ entity: 'brand', entityId: b.id, action: 'create', summary: nameAr, after: b });
  return b;
}

export function updateBrand(db: WinxDb, id: string, patch: Partial<Omit<Brand, 'id' | 'createdAt'>>): Brand {
  const b = db.brands.get(id);
  if (!b) throw new Error('not_found');
  const nb = { ...b, ...patch, updatedAt: nowIso() };
  db.brands.put(nb);
  db.logAudit({ entity: 'brand', entityId: id, action: patch.status === 'ARCHIVED' ? 'archive' : 'update', summary: nb.nameAr, before: b, after: nb });
  return nb;
}

export function upsertSupplier(db: WinxDb, s: Partial<Supplier> & { nameAr: string }): Supplier {
  const now = nowIso();
  const cur = s.id ? db.suppliers.get(s.id) : null;
  const ns: Supplier = { id: cur?.id ?? newId('sup'), nameAr: s.nameAr, nameEn: s.nameEn ?? cur?.nameEn ?? '', aliases: s.aliases ?? cur?.aliases ?? [], contact: s.contact ?? cur?.contact ?? '', notes: s.notes ?? cur?.notes ?? '', defaultDiscountPct: s.defaultDiscountPct ?? cur?.defaultDiscountPct ?? null, active: s.active ?? cur?.active ?? true, createdAt: cur?.createdAt ?? now, updatedAt: now };
  db.suppliers.put(ns);
  db.logAudit({ entity: 'supplier', entityId: ns.id, action: cur ? 'update' : 'create', summary: ns.nameAr });
  return ns;
}

/** Create a system with a DRAFT recipe from the family template (all parameters empty). */
export function createSystem(db: WinxDb, input: { brandId: string; nameAr: string; nameEn?: string; family: ProfileSystem['family']; series?: string }): { system: ProfileSystem; recipe: Recipe | null } {
  const now = nowIso();
  const s: ProfileSystem = { id: newId('sys'), brandId: input.brandId, nameAr: input.nameAr, nameEn: input.nameEn ?? '', family: input.family, series: input.series ?? '', frameDepthMm: null, chambers: null, status: 'DRAFT', notes: '', createdAt: now, updatedAt: now };
  let recipe: Recipe | null = null;
  db.tx(() => {
    db.systems.put(s);
    const fam = input.family === 'sliding' || input.family === 'casement' || input.family === 'door' || input.family === 'folding' ? input.family : null;
    const t = fam ? templateForFamily(fam) : undefined;
    if (t) {
      recipe = instantiateTemplate(t, { id: newId('rcp'), systemId: s.id, key: `${s.id}.${t.family}`, status: 'DRAFT', now, nameSuffix: s.nameAr });
      db.recipes.put(recipe);
    }
    db.logAudit({ entity: 'system', entityId: s.id, action: 'create', summary: s.nameAr });
  });
  return { system: s, recipe };
}

// ------------------------------------------------------------------ materials

export type MaterialInput = Partial<Omit<Material, 'id' | 'createdAt' | 'updatedAt' | 'version'>> & { nameAr: string; category: Material['category'] };

export function createMaterial(db: WinxDb, input: MaterialInput, now = nowIso()): Material {
  if (!input.nameAr.trim()) throw new Error('name_required');
  const code = input.code ? normalizeCode(input.code) : null;
  const m: Material = {
    id: newId('mat'),
    sku: input.sku ?? `${code ?? 'M'}-${Date.now().toString(36).toUpperCase()}`,
    code,
    codeRaw: input.codeRaw ?? input.code ?? null,
    brandId: input.brandId ?? null,
    systemId: input.systemId ?? null,
    supplierId: input.supplierId ?? null,
    nameAr: input.nameAr.trim(),
    nameEn: input.nameEn ?? '',
    category: input.category,
    role: input.role ?? null,
    colorGroup: input.colorGroup ?? null,
    saleUnit: input.saleUnit ?? 'unknown',
    packSize: input.packSize ?? null,
    stockLengthMm: input.stockLengthMm ?? null,
    stockLengthStatus: input.stockLengthStatus ?? (input.stockLengthMm ? 'confirmed' : 'unknown'),
    kgPerM: input.kgPerM ?? null,
    thicknessMm: input.thicknessMm ?? null,
    rollWidthMm: input.rollWidthMm ?? null,
    rollLengthMm: input.rollLengthMm ?? null,
    discountEligible: input.discountEligible ?? null,
    status: input.status ?? 'ESTIMATE_ONLY',
    archived: false,
    attrs: input.attrs ?? {},
    source: input.source ?? null,
    notes: input.notes ?? '',
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  validateMaterial(m);
  db.materials.put(m);
  db.logAudit({ entity: 'material', entityId: m.id, action: 'create', summary: m.nameAr, after: m });
  return m;
}

export function validateMaterial(m: Material) {
  if (m.stockLengthMm != null && (!(m.stockLengthMm > 0) || m.stockLengthMm > 20000)) throw new Error('invalid_stock_length');
  if (m.packSize != null && !(m.packSize > 0)) throw new Error('invalid_pack_size');
  if (m.kgPerM != null && !D(m.kgPerM).gt(0)) throw new Error('invalid_kg_per_m');
  if (m.saleUnit === 'pack' && !m.packSize) throw new Error('pack_size_required');
}

export function updateMaterial(db: WinxDb, id: string, patch: Partial<Omit<Material, 'id' | 'createdAt' | 'version'>>, expectedVersion?: number): Material {
  const m = db.materials.get(id);
  if (!m) throw new Error('not_found');
  if (expectedVersion != null && m.version !== expectedVersion) throw new Error('edit_conflict');
  const nm: Material = { ...m, ...patch, code: patch.code !== undefined ? (patch.code ? normalizeCode(patch.code) : null) : m.code, version: m.version + 1, updatedAt: nowIso() };
  if (patch.stockLengthMm !== undefined && patch.stockLengthStatus === undefined) nm.stockLengthStatus = patch.stockLengthMm ? 'confirmed' : 'unknown';
  validateMaterial(nm);
  db.materials.put(nm);
  db.logAudit({ entity: 'material', entityId: id, action: 'update', summary: nm.nameAr, before: diffObj(m, nm, 'before'), after: diffObj(m, nm, 'after') });
  return nm;
}

export function duplicateMaterial(db: WinxDb, id: string, overrides: Partial<Material> = {}): Material {
  const m = db.materials.get(id);
  if (!m) throw new Error('not_found');
  const { id: _i, createdAt: _c, updatedAt: _u, version: _v, ...rest } = m;
  return createMaterial(db, { ...rest, sku: `${m.sku}-COPY`, nameAr: `${m.nameAr} (نسخة)`, source: null, ...overrides });
}

export function setArchived(db: WinxDb, id: string, archived: boolean) {
  const m = db.materials.get(id);
  if (!m) throw new Error('not_found');
  db.materials.put({ ...m, archived, version: m.version + 1, updatedAt: nowIso() });
  db.logAudit({ entity: 'material', entityId: id, action: archived ? 'archive' : 'restore', summary: m.nameAr });
}

// ------------------------------------------------------------------ prices

export interface CatalogRow {
  material: Material;
  price: PriceRecord | null;
  pending: boolean;
  brandName: string;
  systemName: string;
}

export function catalogRows(db: WinxDb, filter: { brandId?: string | null; systemId?: string; category?: string; search?: string; includeArchived?: boolean; asOf?: string } = {}): CatalogRow[] {
  const asOf = filter.asOf ?? today();
  const prices = db.prices.list();
  const brands = new Map(db.brands.list().map((b) => [b.id, b.nameAr]));
  const systems = new Map(db.systems.list().map((s) => [s.id, s.nameAr]));
  const q = filter.search ? matchKey(filter.search) : '';
  return db.materials
    .list()
    .filter((m) => (filter.includeArchived || !m.archived) && (filter.brandId === undefined || m.brandId === filter.brandId) && (!filter.systemId || m.systemId === filter.systemId) && (!filter.category || m.category === filter.category))
    .filter((m) => !q || matchKey(`${m.nameAr} ${m.nameEn} ${m.code ?? ''} ${m.sku}`).includes(q))
    .map((m) => ({ material: m, price: effectivePrice(prices, m.id, asOf), pending: hasPendingPrice(prices, m.id), brandName: m.brandId ? brands.get(m.brandId) ?? '' : '', systemName: m.systemId ? systems.get(m.systemId) ?? '' : '' }))
    .sort((a, b) => a.brandName.localeCompare(b.brandName, 'ar') || (a.material.code ?? '').localeCompare(b.material.code ?? '') || a.material.nameAr.localeCompare(b.material.nameAr, 'ar'));
}

export function priceHistory(db: WinxDb, materialId: string): PriceRecord[] {
  return db.prices.list({ material_id: materialId }).sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || b.createdAt.localeCompare(a.createdAt));
}

/** Add a new price version (old versions are kept for history and old quotes). */
export function setPrice(db: WinxDb, materialId: string, input: { price: string; unit?: Unit; effectiveDate?: string; source?: SourceKind; note?: string; referencePricePerM?: string | null }, now = nowIso()): PriceRecord {
  const m = db.materials.get(materialId);
  if (!m) throw new Error('not_found');
  const val = D(String(input.price).trim().replace(/,/g, ''));
  if (!val.isFinite() || val.lt(0)) throw new Error('invalid_price');
  const unit = input.unit ?? m.saleUnit;
  if (unit === 'unknown') throw new Error('unit_required');
  const date = input.effectiveDate ?? today();
  const cur = effectivePrice(db.prices.list({ material_id: materialId }), materialId, '9999-12-31');
  const pr: PriceRecord = { id: newId('prc'), materialId, priceListId: null, unit, price: val.toFixed(), referencePricePerM: input.referencePricePerM ?? null, currency: 'EGP', taxIncluded: null, effectiveDate: date, status: 'APPROVED', source: input.source ?? 'OWNER_INPUT', sourceRef: null, note: input.note ?? '', supersedesId: cur?.id ?? null, createdAt: now };
  db.tx(() => {
    db.prices.put(pr);
    if (m.saleUnit !== unit) db.materials.put({ ...m, saleUnit: unit, version: m.version + 1, updatedAt: now });
    db.logAudit({ entity: 'price', entityId: pr.id, action: 'create', summary: `${m.nameAr}: ${cur?.price ?? '—'} → ${pr.price} / ${unit}` });
  });
  return pr;
}

export type BulkMode = { kind: 'percent'; value: string } | { kind: 'absolute'; value: string } | { kind: 'set'; value: string };

export interface BulkPreviewRow {
  materialId: string;
  name: string;
  code: string | null;
  unit: Unit;
  before: string | null;
  after: string | null;
  skipped: 'no_price' | 'negative' | null;
}

export function previewBulkPrice(db: WinxDb, materialIds: string[], mode: BulkMode, asOf = today()): BulkPreviewRow[] {
  const prices = db.prices.list();
  return materialIds.map((id) => {
    const m = db.materials.get(id)!;
    const cur = effectivePrice(prices, id, asOf);
    if (!cur && mode.kind !== 'set') return { materialId: id, name: m.nameAr, code: m.code, unit: m.saleUnit, before: null, after: null, skipped: 'no_price' as const };
    const before = cur ? D(cur.price) : D(0);
    const v = D(mode.value);
    const after = mode.kind === 'percent' ? money(before.times(D(1).plus(v.div(100)))) : mode.kind === 'absolute' ? money(before.plus(v)) : money(v);
    if (after.lt(0)) return { materialId: id, name: m.nameAr, code: m.code, unit: cur?.unit ?? m.saleUnit, before: cur?.price ?? null, after: after.toFixed(2), skipped: 'negative' as const };
    return { materialId: id, name: m.nameAr, code: m.code, unit: cur?.unit ?? m.saleUnit, before: cur?.price ?? null, after: after.toFixed(2), skipped: null };
  });
}

/** Apply a previewed bulk update atomically as new price versions. */
export function applyBulkPrice(db: WinxDb, preview: BulkPreviewRow[], meta: { effectiveDate?: string; note: string }): number {
  let n = 0;
  db.tx(() => {
    for (const r of preview) {
      if (r.skipped || r.after == null || r.unit === 'unknown') continue;
      setPrice(db, r.materialId, { price: r.after, unit: r.unit, effectiveDate: meta.effectiveDate, source: 'OWNER_INPUT', note: meta.note || 'تحديث جماعي' });
      n++;
    }
    db.logAudit({ entity: 'price', entityId: 'bulk', action: 'bulk_price', summary: `تحديث جماعي لـ ${n} صنف: ${meta.note}` });
  });
  return n;
}

// ------------------------------------------------------------------ spreadsheet paste

export interface PastePlanRow {
  line: number;
  materialId: string | null;
  match: 'code' | 'name' | 'none' | 'ambiguous';
  code: string | null;
  name: string;
  newPrice: string | null;
  oldPrice: string | null;
  error: string | null;
}

/**
 * Plan a paste from Excel (tab separated): columns code | name | price (header row optional).
 * Matches existing materials by code (+ brand filter), else by exact name. Nothing is written.
 */
export function planPaste(db: WinxDb, text: string, opts: { brandId?: string | null } = {}): PastePlanRow[] {
  const prices = db.prices.list();
  const pool = db.materials.list().filter((m) => !m.archived && (opts.brandId === undefined || m.brandId === opts.brandId));
  const out: PastePlanRow[] = [];
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  lines.forEach((ln, i) => {
    const cells = ln.split('\t').map((c) => c.trim());
    if (i === 0 && cells.some((c) => /سعر|price|كود|code|اسم|name/i.test(c)) && !cells.some((c) => /^\d+([.,]\d+)?$/.test(c))) return;
    const priceCell = [...cells].reverse().find((c) => /^-?\d[\d,]*(\.\d+)?$/.test(c)) ?? null;
    const code = cells.find((c) => /[A-Za-z]/.test(c) && /\d/.test(c)) ?? null;
    const name = cells.find((c) => /[؀-ۿ]/.test(c)) ?? '';
    let mats: typeof pool = [];
    let match: PastePlanRow['match'] = 'none';
    if (code) {
      mats = pool.filter((m) => m.code === normalizeCode(code));
      if (mats.length > 1 && name) mats = mats.filter((m) => matchKey(m.nameAr) === matchKey(name));
      match = 'code';
    }
    if (!mats.length && name) {
      mats = pool.filter((m) => matchKey(m.nameAr) === matchKey(name));
      match = 'name';
    }
    const p = priceCell ? priceCell.replace(/,/g, '') : null;
    const row: PastePlanRow = { line: i + 1, materialId: null, match, code, name, newPrice: p, oldPrice: null, error: null };
    if (mats.length === 1) {
      row.materialId = mats[0].id;
      row.oldPrice = effectivePrice(prices, mats[0].id, today())?.price ?? null;
      if (!row.name) row.name = mats[0].nameAr;
    } else if (mats.length > 1) {
      row.match = 'ambiguous';
      row.error = 'ambiguous_match';
    } else {
      row.match = 'none';
      row.error = 'no_match';
    }
    if (!p) row.error = row.error ?? 'no_price';
    out.push(row);
  });
  return out;
}

export function applyPaste(db: WinxDb, plan: PastePlanRow[], note = 'لصق من Excel'): number {
  let n = 0;
  db.tx(() => {
    for (const r of plan) {
      if (r.error || !r.materialId || !r.newPrice) continue;
      if (r.oldPrice && D(r.oldPrice).eq(r.newPrice)) continue;
      setPrice(db, r.materialId, { price: r.newPrice, note });
      n++;
    }
  });
  return n;
}

// ------------------------------------------------------------------ readiness

export interface BrandReadiness {
  brandId: string;
  materials: number;
  priced: number;
  unpriced: number;
  unitUnknown: number;
  stockLengthUnconfirmed: number;
  systems: number;
  recipes: { id: string; nameAr: string; status: Recipe['status']; missingParams: number; missingRoles: string[] }[];
  level: 'empty' | 'prices_only' | 'estimate_ready' | 'verified';
  messagesAr: string[];
}

/** Honest readiness summary: prices alone never make a brand "ready". */
export function brandReadiness(db: WinxDb, brandId: string, asOf = today()): BrandReadiness {
  const mats = db.materials.list({ brand_id: brandId }).filter((m) => !m.archived);
  const prices = db.prices.list();
  const priced = mats.filter((m) => effectivePrice(prices, m.id, asOf)).length;
  const systems = db.systems.list({ brand_id: brandId });
  const sysIds = new Set(systems.map((s) => s.id));
  const recipes = db.recipes.list().filter((r) => r.systemId && sysIds.has(r.systemId) && r.status !== 'RETIRED');
  const recInfo = recipes.map((r) => {
    const roles = [...new Set(r.components.map((c) => c.role))];
    const missingRoles = roles.filter((role) => !mats.some((m) => m.role === role && (m.systemId === r.systemId || m.systemId == null)) && !db.materials.list({ role }).some((m) => !m.archived && m.brandId == null));
    return { id: r.id, nameAr: r.nameAr, status: r.status, missingParams: r.params.filter((p) => p.value == null).length, missingRoles };
  });
  const msgs: string[] = [];
  let level: BrandReadiness['level'] = 'empty';
  if (mats.length) level = 'prices_only';
  if (recInfo.some((r) => r.status !== 'DRAFT' && r.missingParams === 0 && r.missingRoles.length === 0)) level = 'estimate_ready';
  if (recInfo.some((r) => r.status === 'VERIFIED' && r.missingParams === 0 && r.missingRoles.length === 0)) level = 'verified';
  if (!mats.length) msgs.push('لا توجد أصناف — ارفع قائمة أسعار أو أضف القطاعات يدوياً.');
  if (mats.length && mats.length - priced) msgs.push(`${mats.length - priced} صنف بدون سعر معتمد.`);
  if (level === 'prices_only') msgs.push('الأسعار متاحة لكن قواعد التصنيع (الخصومات والكميات) غير مكتملة — التسعير التفصيلي سيكون غير مكتمل أو مبدئي.');
  if (!recInfo.length) msgs.push('لا توجد وصفة تصنيع لهذه العلامة.');
  return {
    brandId,
    materials: mats.length,
    priced,
    unpriced: mats.length - priced,
    unitUnknown: mats.filter((m) => m.saleUnit === 'unknown').length,
    stockLengthUnconfirmed: mats.filter((m) => m.saleUnit === 'bar' && m.stockLengthStatus === 'inferred_from_price_ratio').length,
    systems: systems.length,
    recipes: recInfo,
    level,
    messagesAr: msgs,
  };
}

function diffObj(a: object, b: object, side: 'before' | 'after'): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const A = a as Record<string, unknown>;
  const B = b as Record<string, unknown>;
  for (const k of Object.keys(B)) if (k !== 'version' && k !== 'updatedAt' && JSON.stringify(A[k]) !== JSON.stringify(B[k])) out[k] = side === 'before' ? A[k] : B[k];
  return out;
}

// ------------------------------------------------------------------ role → item links

/**
 * The owner's explicit choice of which catalog item fills a recipe role in a system
 * (optionally per colour). Resolves "ambiguous" and "missing" items without guessing.
 * Passing materialId = null removes the link.
 */
export function setRoleMapping(db: WinxDb, input: { systemId: string; role: string; colorGroup: string | null; materialId: string | null }): RoleMapping | null {
  if (!db.systems.get(input.systemId)) throw new Error('not_found');
  if (input.materialId && !db.materials.get(input.materialId)) throw new Error('not_found');
  const existing = db.roleMappings.list({ system_id: input.systemId }).filter((m) => m.role === input.role && m.colorGroup === input.colorGroup);
  let saved: RoleMapping | null = null;
  db.tx(() => {
    for (const e of existing) db.roleMappings.delete(e.id);
    if (input.materialId) {
      saved = { id: existing[0]?.id ?? newId('map'), systemId: input.systemId, role: input.role, colorGroup: input.colorGroup, materialId: input.materialId };
      db.roleMappings.put(saved);
    }
    db.logAudit({ entity: 'role_mapping', entityId: input.systemId, action: input.materialId ? 'update' : 'delete', summary: `${input.role} → ${input.materialId ?? '—'}` });
  });
  return saved;
}

export function roleMappingFor(db: WinxDb, systemId: string, role: string, colorGroup: string | null): RoleMapping | null {
  const maps = db.roleMappings.list({ system_id: systemId }).filter((m) => m.role === role);
  return maps.find((m) => m.colorGroup === colorGroup) ?? null;
}
