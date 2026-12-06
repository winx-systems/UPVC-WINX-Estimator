// Project lifecycle, estimate runs/snapshots, brand comparison, price-only scenarios and quotes.
import { runEstimate } from '../domain/engine';
import { effectivePrice } from '../domain/catalog';
import { D, money, sum } from '../domain/money';
import type { EstimateGate, EstimateResult, GlazingSpec, OpeningLine, Project, ScreenSpec } from '../domain/types';
import { newId, type WinxDb } from '../data/db';
import type { EstimateRecord, QuoteRecord } from '../data/records';
import { defaultCostSettings } from '../data/seed';

const nowIso = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

export function nextProjectNumber(db: WinxDb, year = new Date().getFullYear()): string {
  const n = db.projects.list().filter((p) => p.number.startsWith(`${year}-`)).length + 1;
  return `${year}-${String(n).padStart(4, '0')}`;
}

export function newProject(db: WinxDb, input: Partial<Project> & { name: string }): Project {
  const now = nowIso();
  const s = db.appSettings;
  const p: Project = {
    id: newId('prj'),
    number: input.number ?? nextProjectNumber(db),
    name: input.name,
    customerName: input.customerName ?? '',
    customerPhone: input.customerPhone ?? '',
    site: input.site ?? '',
    status: 'DRAFT',
    mode: input.mode ?? 'DETAILED',
    quick: input.quick ?? null,
    lines: input.lines ?? [],
    settings: input.settings ?? structuredClone(s?.defaultCostSettings ?? defaultCostSettings()),
    paramOverrides: input.paramOverrides ?? {},
    notes: input.notes ?? '',
    isTestOnly: input.isTestOnly ?? false,
    createdAt: now,
    updatedAt: now,
  };
  db.projects.put(p);
  db.logAudit({ entity: 'project', entityId: p.id, action: 'create', summary: p.name });
  return p;
}

export function saveProject(db: WinxDb, p: Project): Project {
  const np = { ...p, updatedAt: nowIso() };
  db.projects.put(np);
  return np;
}

export function duplicateProject(db: WinxDb, id: string): Project {
  const p = db.projects.get(id);
  if (!p) throw new Error('not_found');
  return newProject(db, { ...structuredClone(p), name: `${p.name} (نسخة)`, number: undefined, lines: p.lines.map((l) => ({ ...l, id: newId('ln') })) });
}

export function defaultGlazing(): GlazingSpec {
  return { type: 'double', mode: 'RAW_ASSEMBLY', paneMaterialIds: [null, null], gapsMm: [null], readyMadeMaterialId: null };
}
export function defaultScreen(): ScreenSpec {
  return { type: 'sliding', count: 1, meshMaterialId: null };
}

export function newLine(p: Project, over: Partial<OpeningLine> = {}): OpeningLine {
  const n = p.lines.length + 1;
  return {
    id: newId('ln'),
    code: `W${n}`,
    label: '',
    location: '',
    family: 'sliding',
    widthMm: 1500,
    heightMm: 2000,
    qty: 1,
    systemId: null,
    recipeId: null,
    colorGroup: 'white_beige',
    glassLeaves: 2,
    screenLeaves: 1,
    tracks: 3,
    glazing: defaultGlazing(),
    screen: defaultScreen(),
    geometry: null,
    notes: '',
    ...over,
  };
}

/** Defaults for a new opening chosen by the owner (quick setup); empty when none were set. */
export function lineDefaultsFor(db: WinxDb): Partial<OpeningLine> {
  const d = db.appSettings?.lineDefaults;
  return d ? structuredClone(d) : {};
}

export function estimateProject(db: WinxDb, p: Project, asOf = today()): EstimateResult {
  return runEstimate(p, db.catalogSnapshot(), { asOf, now: nowIso() });
}

/** Save an immutable estimate snapshot (project + result + price snapshot). */
export function saveEstimate(db: WinxDb, p: Project, result: EstimateResult, label = ''): EstimateRecord {
  const rev = db.estimates.list({ project_id: p.id }).reduce((m, e) => Math.max(m, e.revision), 0) + 1;
  const rec: EstimateRecord = {
    id: newId('est'),
    projectId: p.id,
    revision: rev,
    label: label || `مراجعة ${rev}`,
    gate: result.gate,
    sellingTotal: result.totals.sellingTotal ?? result.totals.sellingNet,
    knownMaterials: result.totals.knownMaterials,
    createdAt: result.createdAt,
    projectSnapshot: structuredClone(p),
    result,
  };
  db.estimates.put(rec);
  db.logAudit({ entity: 'estimate', entityId: rec.id, action: 'create', summary: `${p.name} — ${rec.label} (${rec.gate})` });
  return rec;
}

export interface ComparisonEntry {
  systemId: string;
  systemName: string;
  brandName: string;
  gate: EstimateGate;
  knownMaterials: string;
  materialsComplete: boolean;
  sellingNet: string | null;
  sellPerM2: string | null;
  missingLines: number;
  diagnostics: number;
  result: EstimateResult;
}

/** Same geometry and specification, different brand/system. Incomplete alternatives are never ranked as cheapest. */
export function compareSystems(db: WinxDb, p: Project, systemIds: string[], asOf = today()): ComparisonEntry[] {
  const cat = db.catalogSnapshot();
  const out = systemIds.map((sid) => {
    const sys = cat.systems.find((s) => s.id === sid);
    const clone: Project = { ...structuredClone(p), lines: p.lines.map((l) => ({ ...l, systemId: sid, recipeId: null })) };
    const r = runEstimate(clone, cat, { asOf, now: nowIso() });
    return {
      systemId: sid,
      systemName: sys?.nameAr ?? sid,
      brandName: cat.brands.find((b) => b.id === sys?.brandId)?.nameAr ?? '',
      gate: r.gate,
      knownMaterials: r.totals.knownMaterials,
      materialsComplete: r.totals.materialsComplete,
      sellingNet: r.totals.sellingNet,
      sellPerM2: r.totals.sellPerM2,
      missingLines: r.totals.missingLines,
      diagnostics: r.diagnostics.length,
      result: r,
    };
  });
  return out.sort((a, b) => {
    const ca = a.materialsComplete && a.sellingNet != null;
    const cb = b.materialsComplete && b.sellingNet != null;
    if (ca !== cb) return ca ? -1 : 1;
    if (ca && cb) return D(a.sellingNet!).cmp(b.sellingNet!);
    return 0;
  });
}

// ------------------------------------------------------------------ price-only scenario (spec A.3 / T54)

export interface ScenarioItem {
  labelAr: string;
  qty: string; // purchase units (e.g. bars) — explicit scenario input, not a computed BOM
  materialIds: (string | null)[]; // one per alternative
}

export interface ScenarioResult {
  kind: 'PRICE_ONLY_SCENARIO';
  /** Never purchase or production output. */
  purchaseAllowed: false;
  productionAllowed: false;
  alternatives: { subtotal: string; complete: boolean; missing: string[] }[];
  rows: { labelAr: string; qty: string; cells: ({ materialId: string; code: string | null; unitPrice: string; unit: string; subtotal: string } | null)[] }[];
  differences: { vsFirst: string; pctOfFirst: string | null }[];
  noticeAr: string;
}

export function priceScenario(db: WinxDb, items: ScenarioItem[], alternatives: number, asOf = today()): ScenarioResult {
  const prices = db.prices.list();
  const rows: ScenarioResult['rows'] = [];
  const totals = Array.from({ length: alternatives }, () => [] as ReturnType<typeof D>[]);
  const missing = Array.from({ length: alternatives }, () => [] as string[]);
  for (const it of items) {
    const cells = Array.from({ length: alternatives }, (_, i) => {
      const id = it.materialIds[i];
      const m = id ? db.materials.get(id) : null;
      const pr = m ? effectivePrice(prices, m.id, asOf) : null;
      if (!m || !pr) {
        missing[i].push(it.labelAr);
        return null;
      }
      const sub = money(D(pr.price).times(it.qty));
      totals[i].push(sub);
      return { materialId: m.id, code: m.code, unitPrice: pr.price, unit: pr.unit, subtotal: sub.toFixed(2) };
    });
    rows.push({ labelAr: it.labelAr, qty: it.qty, cells });
  }
  const subs = totals.map((t) => money(sum(t)));
  return {
    kind: 'PRICE_ONLY_SCENARIO',
    purchaseAllowed: false,
    productionAllowed: false,
    alternatives: subs.map((s, i) => ({ subtotal: s.toFixed(2), complete: missing[i].length === 0, missing: missing[i] })),
    rows,
    differences: subs.map((s) => ({ vsFirst: money(subs[0].minus(s)).toFixed(2), pctOfFirst: subs[0].isZero() ? null : subs[0].minus(s).div(subs[0]).times(100).toDecimalPlaces(2).toFixed(2) })),
    noticeAr: 'مقارنة أسعار فقط بكميات افتراضية مدخلة يدوياً — ليست حصر خامات ولا قائمة قص ولا عرض سعر معتمد.',
  };
}

// ------------------------------------------------------------------ quotes

export function createQuote(db: WinxDb, estimateId: string, opt: { validDays?: number; terms?: string } = {}): QuoteRecord {
  const est = db.estimates.get(estimateId);
  if (!est) throw new Error('not_found');
  if (est.gate === 'BLOCKED') throw new Error('estimate_blocked');
  const s = db.appSettings;
  const n = db.quotes.count() + 1;
  const now = nowIso();
  const validDays = opt.validDays ?? s?.company.quoteValidityDays ?? 15;
  const q: QuoteRecord = {
    id: newId('quo'),
    projectId: est.projectId,
    estimateId,
    number: `Q-${new Date().getFullYear()}-${String(n).padStart(4, '0')}`,
    createdAt: now,
    validUntil: new Date(Date.now() + validDays * 86400000).toISOString().slice(0, 10),
    terms: opt.terms ?? s?.company.quoteTermsAr ?? '',
    status: 'DRAFT',
    snapshot: { company: s?.company ?? null, gate: est.gate, provisional: est.gate !== 'VERIFIED_ESTIMATE', totals: est.result.totals, openings: est.result.openings, projectName: est.projectSnapshot.name, customerName: est.projectSnapshot.customerName, site: est.projectSnapshot.site, lines: est.projectSnapshot.lines, assumptions: est.result.assumptions },
  };
  db.quotes.put(q);
  db.logAudit({ entity: 'quote', entityId: q.id, action: 'create', summary: q.number });
  return q;
}
