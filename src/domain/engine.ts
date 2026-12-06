// Deterministic estimation engine. Pure function of (project, catalog snapshot, options).
// The UI never computes official numbers; it calls this engine and displays the result.
import { D, Decimal, ZERO, money, moneyStr, qty, str, sum, decOrNull } from './money';
import { DslError, MissingParamError, evalExpr, exprRefs, orderDerived, validateRecipe, type Scope } from './dsl';
import { effectivePrice, hasPendingPrice, pickRecipe, resolveRole, type CatalogSnapshot } from './catalog';
import { optimizeCuts, packRoll, type PieceRequest, type RectPiece } from './cutting';
import { ROLE_MAP } from './roles';
import { quickCounts } from './quick';
import type {
  AssumptionEntry,
  ComponentKind,
  CutPlan,
  Diagnostic,
  EstimateGate,
  EstimateLine,
  EstimateResult,
  Expr,
  LineStatus,
  Material,
  OpeningLine,
  PriceRecord,
  Project,
  Recipe,
  RecipeComponent,
  Unit,
} from './types';

export const ENGINE_VERSION = '1.0.0';

export interface EstimateOptions {
  asOf: string; // YYYY-MM-DD price effective date
  now: string; // ISO timestamp recorded in result
  remnants?: Record<string, { id: string; lengthMm: number }[]>; // per materialId
}

// --------------------------------------------------------------- hashing
export function fnv1a(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

// --------------------------------------------------------------- requirement collection
interface ProfileNeed {
  kind: 'profile' | 'reinforcement';
  pieces: PieceRequest[];
}
interface GlassNeed {
  kind: 'glass';
  areaM2: Decimal;
  panes: number;
}
interface MeshNeed {
  kind: 'mesh';
  rects: RectPiece[];
}
interface QtyNeed {
  kind: 'hardware' | 'consumable' | 'igu';
  quantity: Decimal;
  unit: Unit;
}
type Need = ProfileNeed | GlassNeed | MeshNeed | QtyNeed;

interface Group {
  key: string;
  role: string;
  material: Material | null;
  resolution: 'ok' | 'missing' | 'ambiguous';
  candidates: string[];
  colorGroup: string | null;
  need: Need;
  openings: Map<string, number>;
  trace: string[];
  label?: string;
}

const PIECE_KINDS = new Set<ComponentKind>(['profile', 'reinforcement']);

function isInt(d: Decimal) {
  return d.isInteger();
}

export function validateProject(project: Project): Diagnostic[] {
  const diags: Diagnostic[] = [];
  if (project.mode === 'QUICK_AREA') {
    const q = project.quick;
    const area = decOrNull(q?.requestedAreaM2 ?? null);
    if (!q || !area || area.lte(0)) diags.push({ severity: 'blocking', code: 'invalid_requested_area', path: 'quick.requestedAreaM2' });
    if (!q || !(q.averageWidthMm > 0) || !(q.averageHeightMm > 0)) diags.push({ severity: 'blocking', code: 'invalid_average_size', path: 'quick' });
  }
  if (!project.lines.length) diags.push({ severity: 'blocking', code: 'no_openings', path: 'lines' });
  const codes = new Map<string, number>();
  project.lines.forEach((l, i) => {
    const path = `lines[${i}]`;
    codes.set(l.code, (codes.get(l.code) ?? 0) + 1);
    if (project.mode === 'DETAILED') {
      if (!(Number.isFinite(l.widthMm) && l.widthMm > 0)) diags.push({ severity: 'blocking', code: 'invalid_width', path, params: { code: l.code } });
      if (!(Number.isFinite(l.heightMm) && l.heightMm > 0)) diags.push({ severity: 'blocking', code: 'invalid_height', path, params: { code: l.code } });
      if (!(Number.isInteger(l.qty) && l.qty > 0)) diags.push({ severity: 'blocking', code: 'invalid_qty', path, params: { code: l.code } });
    }
    if (!Number.isInteger(l.glassLeaves) || l.glassLeaves < 0) diags.push({ severity: 'blocking', code: 'invalid_leaves', path, params: { code: l.code } });
    if (!Number.isInteger(l.screenLeaves) || l.screenLeaves < 0) diags.push({ severity: 'blocking', code: 'invalid_leaves', path, params: { code: l.code } });
    if (l.screen.type === 'none' && l.screenLeaves > 0) diags.push({ severity: 'blocking', code: 'screen_leaves_without_screen', path, params: { code: l.code } });
    if (!l.systemId) diags.push({ severity: 'blocking', code: 'no_system', path, params: { code: l.code } });
    const layers = l.glazing.type === 'single' ? 1 : l.glazing.type === 'double' ? 2 : 3;
    if (l.glazing.mode === 'RAW_ASSEMBLY' && l.glazing.paneMaterialIds.length !== layers) diags.push({ severity: 'blocking', code: 'glazing_layers_mismatch', path, params: { code: l.code } });
    if (l.glazing.type !== 'single' && l.glazing.mode === 'RAW_ASSEMBLY' && l.glazing.gapsMm.length !== layers - 1) diags.push({ severity: 'blocking', code: 'glazing_layers_mismatch', path, params: { code: l.code } });
    if (l.glazing.gapsMm.some((g) => g != null && !(g > 0))) diags.push({ severity: 'blocking', code: 'invalid_glass_gap', path, params: { code: l.code } });
    if (l.geometry) diags.push(...validateGeometry(l));
  });
  for (const [c, n] of codes) if (n > 1) diags.push({ severity: 'warning', code: 'duplicate_opening_code', params: { code: c } });
  return diags;
}

export function validateGeometry(l: OpeningLine): Diagnostic[] {
  const out: Diagnostic[] = [];
  const walk = (node: NonNullable<OpeningLine['geometry']>, w: number, h: number, path: string) => {
    if (node.kind === 'split') {
      const total = node.orientation === 'vertical' ? w : h;
      const sizes = node.sizes ?? [];
      const kids = node.children ?? [];
      if (sizes.length !== kids.length || !kids.length) out.push({ severity: 'blocking', code: 'geometry_invalid_split', path, params: { code: l.code } });
      else if (Math.abs(sizes.reduce((a, b) => a + b, 0) - total) > 0.5) out.push({ severity: 'blocking', code: 'geometry_split_sum', path, params: { code: l.code, expected: total, actual: sizes.reduce((a, b) => a + b, 0) } });
      sizes.forEach((s, i) => {
        if (!(s > 0)) out.push({ severity: 'blocking', code: 'geometry_invalid_split', path, params: { code: l.code } });
        if (kids[i]) walk(kids[i], node.orientation === 'vertical' ? s : w, node.orientation === 'vertical' ? h : s, `${path}.children[${i}]`);
      });
    }
  };
  if (l.geometry) walk(l.geometry, l.widthMm, l.heightMm, 'geometry');
  return out;
}

function glassLayers(l: OpeningLine) {
  return l.glazing.type === 'single' ? 1 : l.glazing.type === 'double' ? 2 : 3;
}

function expandLines(project: Project, diags: Diagnostic[]) {
  if (project.mode !== 'QUICK_AREA' || !project.quick) return { lines: project.lines, quick: null as ReturnType<typeof quickCounts> | null };
  const q = quickCounts(project.quick, project.lines.map((l) => ({ widthMm: l.widthMm || project.quick!.averageWidthMm, heightMm: l.heightMm || project.quick!.averageHeightMm, sharePct: (l as OpeningLine & { sharePct?: string }).sharePct ?? null })));
  if (q.error) diags.push({ severity: 'blocking', code: q.error });
  const lines = project.lines.map((l, i) => ({ ...l, widthMm: l.widthMm || project.quick!.averageWidthMm, heightMm: l.heightMm || project.quick!.averageHeightMm, qty: q.perLine[i]?.modeledCount ?? 0 }));
  return { lines, quick: q };
}

// --------------------------------------------------------------- main
export function runEstimate(project: Project, cat: CatalogSnapshot, opt: EstimateOptions): EstimateResult {
  const diags: Diagnostic[] = validateProject(project);
  const assumptions: AssumptionEntry[] = [];
  const groups = new Map<string, Group>();
  const usedRecipes: Recipe[] = [];
  const s = project.settings;
  const { lines, quick } = expandLines(project, diags);
  const openings: EstimateResult['openings'] = [];
  let modeledArea = ZERO;
  let modeledCount = 0;
  const blockingBefore = diags.some((d) => d.severity === 'blocking');
  const iguAcc = { areaM2: ZERO };

  if (!blockingBefore) {
    for (const line of lines) {
      const area = D(line.widthMm).times(line.heightMm).div(1e6);
      modeledArea = modeledArea.plus(area.times(line.qty));
      modeledCount += line.qty;
      const sys = cat.systems.find((x) => x.id === line.systemId) ?? null;
      const brand = sys ? cat.brands.find((b) => b.id === sys.brandId) : null;
      const recipe = line.family === 'mixed' ? null : pickRecipe(cat, line.systemId, line.family, line.recipeId);
      openings.push({ lineId: line.id, code: line.code, qty: line.qty, areaM2: area.toFixed(), recipeId: recipe?.id ?? null, recipeStatus: recipe?.status ?? null, systemId: line.systemId, glassLeaves: line.glassLeaves, screenLeaves: line.screenLeaves });
      if (brand?.status === 'PLACEHOLDER') diags.push({ severity: 'blocking', code: 'brand_placeholder', params: { code: line.code, brand: brand.nameAr } });
      if (line.family === 'mixed') {
        diags.push({ severity: 'blocking', code: 'unsupported_geometry', params: { code: line.code } });
        continue;
      }
      if (!recipe) {
        diags.push({ severity: 'blocking', code: 'no_recipe', params: { code: line.code, family: line.family } });
        continue;
      }
      const issues = validateRecipe(recipe);
      if (issues.length) {
        diags.push({ severity: 'blocking', code: 'recipe_invalid', params: { code: line.code, detail: issues.map((i) => `${i.code}:${i.detail}`).join('; ').slice(0, 200) } });
        continue;
      }
      if (!usedRecipes.includes(recipe)) usedRecipes.push(recipe);
      if (recipe.status === 'DRAFT') diags.push({ severity: 'warning', code: 'recipe_draft', params: { code: line.code, recipe: recipe.nameAr } });
      if (!recipe.productionAllowed) diags.push({ severity: 'warning', code: 'recipe_no_production', params: { code: line.code, recipe: recipe.nameAr } });
      if (line.qty <= 0) continue;
      collectLine(project, cat, line, recipe, groups, diags, assumptions, iguAcc);
    }
  }

  // Item data the owner accepted as an approximation (quick setup) is listed as an assumption.
  const noteAssumed = (m: Material, field: string, labelAr: string, unit: string) => {
    const a = (m.attrs?.assumed as Record<string, { note?: string }> | undefined)?.[field];
    if (!a) return;
    const value = (m as unknown as Record<string, unknown>)[field];
    assumptions.push({ name: field, labelAr: `${labelAr} — ${m.nameAr}`, value: String(value ?? '—'), unit, source: 'ESTIMATE_ASSUMPTION', evidence: a.note ?? null, scope: m.nameAr });
  };

  // ---------------------------------------------------------- costing per group
  const outLines: EstimateLine[] = [];
  const cutPlans: CutPlan[] = [];
  const priceSnapshot: EstimateResult['priceSnapshot'] = [];
  const discountPct = D(s.supplierDiscountPct || '0');
  const kerf = s.kerfMm;
  const trim = s.endTrimMm;
  const glassWaste = D(s.glassWastePct || '0').div(100);
  const meshWaste = D(s.meshWastePct || '0').div(100);
  const extraDamage = D(s.profileExtraDamagePct || '0').div(100);

  for (const g of [...groups.values()].sort((a, b) => a.key.localeCompare(b.key))) {
    const m = g.material;
    const roleDef = ROLE_MAP.get(g.role);
    const base: EstimateLine = {
      key: g.key,
      kind: g.need.kind,
      category: m?.category ?? roleDef?.category ?? 'other',
      role: g.role,
      materialId: m?.id ?? null,
      nameAr: m?.nameAr ?? roleDef?.ar ?? g.role,
      nameEn: m?.nameEn || roleDef?.en || g.role,
      code: m?.code ?? null,
      colorGroup: g.colorGroup,
      netQty: '0',
      measureUnit: 'piece',
      purchaseQty: null,
      purchaseUnit: m?.saleUnit ?? 'unknown',
      wasteQty: null,
      unitPrice: null,
      priceUnit: null,
      priceRecordId: null,
      priceStatus: null,
      discountEligible: m?.discountEligible ?? null,
      grossCost: null,
      discount: null,
      netCost: null,
      status: 'priced',
      basis: '',
      openings: [...g.openings.entries()].map(([code, n]) => ({ code, qty: n })),
      trace: g.trace,
    };
    const need = g.need;
    // measured quantity
    if ('pieces' in need) {
      base.netQty = qty(D(need.pieces.reduce((a, p2) => a + p2.lengthMm, 0)).div(1000)).toFixed();
      base.measureUnit = 'm';
    } else if (need.kind === 'glass') {
      base.netQty = qty(need.areaM2).toFixed();
      base.measureUnit = 'm2';
    } else if (need.kind === 'mesh') {
      base.netQty = qty(D(need.rects.reduce((a, r) => a + r.widthMm * r.heightMm, 0)).div(1e6)).toFixed();
      base.measureUnit = 'm2';
    } else {
      base.netQty = qty(need.quantity).toFixed();
      base.measureUnit = need.unit;
    }
    const fail = (status: LineStatus, code: string, params: Record<string, string | number | null> = {}) => {
      base.status = status;
      diags.push({ severity: status === 'ambiguous' || status === 'missing_material' || status === 'missing_price' || status === 'unit_unconfirmed' || status === 'missing_data' ? 'error' : 'warning', code, params: { item: base.nameAr, role: g.role, ...params } });
      outLines.push(base);
    };
    if (g.key.startsWith('missingparam:')) {
      base.status = 'missing_data';
      base.nameAr = g.label ?? base.nameAr;
      base.netQty = '0';
      outLines.push(base);
      continue;
    }
    if (g.resolution !== 'ok' || !m) {
      fail(g.resolution === 'ambiguous' ? 'ambiguous' : 'missing_material', g.resolution === 'ambiguous' ? 'material_ambiguous' : 'material_missing', { candidates: g.candidates.join(' | ') });
      continue;
    }
    const price = effectivePrice(cat.prices, m.id, opt.asOf);
    if (!price) {
      fail('missing_price', hasPendingPrice(cat.prices, m.id) ? 'price_pending_review' : 'price_missing');
      continue;
    }
    base.unitPrice = price.price;
    base.priceUnit = price.unit;
    base.priceRecordId = price.id;
    base.priceStatus = price.status;
    if (!priceSnapshot.some((x) => x.priceRecordId === price.id)) priceSnapshot.push({ materialId: m.id, priceRecordId: price.id, price: price.price, unit: price.unit, effectiveDate: price.effectiveDate, status: price.status });
    if (price.unit === 'unknown') {
      fail('unit_unconfirmed', 'price_unit_unconfirmed');
      continue;
    }
    const P = D(price.price);
    let gross: Decimal | null = null;

    if ('pieces' in need) {
      const totalM = D(need.pieces.reduce((a, p2) => a + p2.lengthMm, 0)).div(1000);
      const usesBars = price.unit === 'bar' || (price.unit === 'kg' && m.stockLengthMm != null);
      let purchaseM = totalM;
      if (usesBars) {
        if (m.stockLengthMm == null) {
          fail('missing_data', 'missing_stock_length');
          continue;
        }
        if (kerf == null || trim == null) {
          fail('missing_data', 'missing_cutting_settings');
          continue;
        }
        const plan = optimizeCuts(need.pieces, { stockLengthMm: m.stockLengthMm, kerfMm: kerf, trimMm: trim, minReusableRemnantMm: s.minReusableRemnantMm, remnants: opt.remnants?.[m.id] }, { materialId: m.id, materialName: m.nameAr, code: m.code, colorGroup: g.colorGroup });
        cutPlans.push(plan);
        if (plan.infeasible.length) {
          fail('missing_data', 'piece_longer_than_stock', { length: plan.infeasible[0].lengthMm, stock: m.stockLengthMm });
          continue;
        }
        let bars = plan.newBars;
        if (extraDamage.gt(0)) bars = D(bars).times(D(1).plus(extraDamage)).ceil().toNumber();
        purchaseM = D(bars).times(m.stockLengthMm).div(1000);
        base.purchaseQty = String(bars);
        base.purchaseUnit = 'bar';
        base.wasteQty = qty(purchaseM.minus(totalM)).toFixed();
        if (price.unit === 'bar') {
          gross = P.times(bars);
          base.basis = `${bars} عود × ${price.price}`;
        }
      }
      if (price.unit === 'm') {
        gross = P.times(usesBars ? purchaseM : totalM);
        if (!usesBars) {
          base.purchaseQty = qty(totalM).toFixed();
          base.purchaseUnit = 'm';
        }
        base.basis = `${qty(usesBars ? purchaseM : totalM).toFixed()} م × ${price.price}`;
      } else if (price.unit === 'kg') {
        const kgm = decOrNull(m.kgPerM);
        if (!kgm) {
          fail('missing_data', 'missing_kg_per_m');
          continue;
        }
        noteAssumed(m, 'kgPerM', 'وزن المتر', 'kg/m');
        const kg = qty(purchaseM.times(kgm));
        gross = P.times(kg);
        base.purchaseQty = base.purchaseUnit === 'bar' ? base.purchaseQty : kg.toFixed();
        base.basis = `${kg.toFixed()} كجم (${qty(purchaseM).toFixed()} م × ${m.kgPerM} كجم/م) × ${price.price}`;
      } else if (price.unit !== 'bar') {
        fail('missing_data', 'unit_mismatch', { need: 'bar/m/kg', price: price.unit });
        continue;
      }
    } else if (need.kind === 'glass') {
      if (price.unit !== 'm2') {
        fail('missing_data', 'unit_mismatch', { need: 'm2', price: price.unit });
        continue;
      }
      const purchase = qty(need.areaM2.times(D(1).plus(glassWaste)));
      base.purchaseQty = purchase.toFixed();
      base.purchaseUnit = 'm2';
      base.wasteQty = qty(purchase.minus(need.areaM2)).toFixed();
      gross = P.times(purchase);
      base.basis = `${purchase.toFixed()} م² (${need.panes} لوح، هالك ${s.glassWastePct}%) × ${price.price}`;
    } else if (need.kind === 'mesh') {
      if (price.unit === 'roll') {
        if (!m.rollWidthMm || !m.rollLengthMm) {
          fail('missing_data', 'missing_roll_size');
          continue;
        }
        noteAssumed(m, 'rollWidthMm', 'عرض اللفة', 'mm');
        noteAssumed(m, 'rollLengthMm', 'طول اللفة', 'mm');
        const pack = packRoll(need.rects, m.rollWidthMm, m.rollLengthMm, true);
        if (!pack.feasible) {
          fail('missing_data', 'mesh_cut_exceeds_roll', { width: pack.infeasible[0].widthMm, roll: m.rollWidthMm });
          continue;
        }
        base.purchaseQty = String(pack.rolls);
        base.purchaseUnit = 'roll';
        base.wasteQty = qty(D(pack.purchasedAreaM2).minus(pack.usedAreaM2)).toFixed();
        gross = P.times(pack.rolls);
        base.basis = `${pack.rolls} لفة (${m.rollWidthMm}×${m.rollLengthMm} مم، تعبئة شرائح) × ${price.price}`;
      } else if (price.unit === 'm2') {
        const a = qty(D(need.rects.reduce((x, r) => x + r.widthMm * r.heightMm, 0)).div(1e6).times(D(1).plus(meshWaste)));
        base.purchaseQty = a.toFixed();
        base.purchaseUnit = 'm2';
        gross = P.times(a);
        base.basis = `${a.toFixed()} م² × ${price.price}`;
      } else {
        fail('missing_data', 'unit_mismatch', { need: 'roll/m2', price: price.unit });
        continue;
      }
    } else {
      // quantity based (hardware / consumables / IGU components)
      const q = need.quantity;
      const u = need.unit;
      let purchase: Decimal;
      if (price.unit === 'pack') {
        if (!m.packSize) {
          fail('missing_data', 'missing_pack_size');
          continue;
        }
        if (u !== 'piece') {
          fail('missing_data', 'unit_mismatch', { need: u, price: 'pack' });
          continue;
        }
        purchase = q.div(m.packSize).ceil();
        base.basis = `${purchase.toFixed()} عبوة (${m.packSize}) لاحتياج ${qty(q).toFixed()} قطعة × ${price.price}`;
      } else if (price.unit === 'piece' && u === 'm' && m.stockLengthMm) {
        // sold per piece of a known length (e.g. screen spline), needed in metres
        purchase = q.times(1000).div(m.stockLengthMm).ceil();
        noteAssumed(m, 'stockLengthMm', 'طول القطعة', 'mm');
        base.basis = `${purchase.toFixed()} قطعة (${m.stockLengthMm} مم لكل قطعة) لاحتياج ${qty(q).toFixed()} م × ${price.price}`;
      } else if (price.unit === 'piece' || price.unit === 'set') {
        if (u !== 'piece' && u !== 'set') {
          fail('missing_data', 'unit_mismatch', { need: u, price: price.unit });
          continue;
        }
        purchase = q.ceil();
        base.basis = `${purchase.toFixed()} × ${price.price}`;
      } else if (price.unit === 'm' || price.unit === 'kg' || price.unit === 'm2') {
        if (u !== price.unit) {
          fail('missing_data', 'unit_mismatch', { need: u, price: price.unit });
          continue;
        }
        purchase = qty(q);
        base.basis = `${purchase.toFixed()} ${price.unit} × ${price.price}`;
      } else if (price.unit === 'roll' && u === 'm' && m.rollLengthMm) {
        purchase = q.times(1000).div(m.rollLengthMm).ceil();
        base.basis = `${purchase.toFixed()} لفة × ${price.price}`;
      } else {
        fail('missing_data', 'unit_mismatch', { need: u, price: price.unit });
        continue;
      }
      base.purchaseQty = purchase.toFixed();
      base.purchaseUnit = price.unit;
      gross = P.times(purchase);
    }

    if (gross == null) {
      fail('missing_data', 'cost_not_computable');
      continue;
    }
    const grossR = money(gross);
    const disc = m.discountEligible === false ? ZERO : money(grossR.times(discountPct).div(100));
    base.grossCost = grossR.toFixed(2);
    base.discount = disc.toFixed(2);
    base.netCost = grossR.minus(disc).toFixed(2);
    outLines.push(base);
  }

  // ---------------------------------------------------------- labor & other costs
  const missingRates: string[] = [];
  const rate = (v: string | null, name: string) => {
    const d = decOrNull(v);
    if (d == null) missingRates.push(name);
    return d ?? ZERO;
  };
  const areaForLabor = modeledArea;
  const iguArea = iguAcc.areaM2;
  const laborFab = money(rate(s.laborFabricationPerM2, 'laborFabricationPerM2').times(areaForLabor));
  const laborInst = money(rate(s.laborInstallationPerM2, 'laborInstallationPerM2').times(areaForLabor));
  const laborOpen = money(rate(s.laborPerOpening, 'laborPerOpening').times(modeledCount));
  const laborIgu = iguArea.gt(0) ? money(rate(s.iguAssemblyLaborPerM2, 'iguAssemblyLaborPerM2').times(iguArea)) : ZERO;
  const labor = laborFab.plus(laborInst).plus(laborOpen).plus(laborIgu);
  const transport = money(rate(s.transportFixed, 'transportFixed'));
  const other = money(sum(s.otherCosts.map((o) => decOrNull(o.amount) ?? ZERO)));
  for (const r of missingRates) diags.push({ severity: 'warning', code: 'business_rate_not_set', params: { rate: r } });

  const priced = outLines.filter((l) => l.status === 'priced');
  const knownMaterials = money(sum(priced.map((l) => D(l.netCost!))));
  const supplierDiscount = money(sum(priced.map((l) => D(l.discount ?? '0'))));
  const byCat: Record<string, Decimal> = {};
  for (const l of priced) byCat[l.category] = (byCat[l.category] ?? ZERO).plus(D(l.netCost!));
  const missingLines = outLines.filter((l) => l.status !== 'priced').length;
  const materialsComplete = missingLines === 0 && !diags.some((d) => d.severity === 'blocking');
  const overheadPct = rate(s.overheadPct, 'overheadPct');
  const overhead = money(knownMaterials.plus(labor).times(overheadPct).div(100));
  const baseCost = knownMaterials.plus(labor).plus(transport).plus(overhead).plus(other);
  const contingency = money(baseCost.times(rate(s.contingencyPct, 'contingencyPct')).div(100));
  const cwc = baseCost.plus(contingency);
  const rateP = D(s.pricingRatePct || '0').div(100);
  let knownSelling: Decimal;
  if (s.pricingMode === 'MARGIN') {
    if (rateP.gte(1)) {
      diags.push({ severity: 'blocking', code: 'margin_out_of_range' });
      knownSelling = cwc;
    } else knownSelling = money(cwc.div(D(1).minus(rateP)));
  } else knownSelling = money(cwc.times(D(1).plus(rateP)));
  if (rateP.lt(0)) diags.push({ severity: 'warning', code: 'negative_margin' });
  const taxPct = decOrNull(s.taxPct);
  const complete = materialsComplete && !diags.some((d) => d.severity === 'blocking');
  const tax = taxPct ? money(knownSelling.times(taxPct).div(100)) : ZERO;
  const reqArea = quick ? decOrNull(project.quick!.requestedAreaM2 || null) : null;
  const denom = reqArea && reqArea.gt(0) ? reqArea : modeledArea;

  // ---------------------------------------------------------- assumptions from settings
  assumptions.push({ name: 'glassWastePct', labelAr: 'نسبة هالك الزجاج', value: s.glassWastePct, unit: '%', source: 'ESTIMATE_ASSUMPTION', evidence: null, scope: 'project' });
  if (kerf != null) assumptions.push({ name: 'kerfMm', labelAr: 'سمك سلاح المنشار لكل قطعة', value: String(kerf), unit: 'mm', source: 'ESTIMATE_ASSUMPTION', evidence: null, scope: 'project' });
  if (trim != null) assumptions.push({ name: 'endTrimMm', labelAr: 'تشذيب طرف العود', value: String(trim), unit: 'mm', source: 'ESTIMATE_ASSUMPTION', evidence: null, scope: 'project' });

  // ---------------------------------------------------------- gate
  let gate: EstimateGate;
  if (diags.some((d) => d.severity === 'blocking')) gate = 'BLOCKED';
  else if (!complete) gate = 'INCOMPLETE';
  else {
    const allVerified = usedRecipes.every((r) => r.status === 'VERIFIED');
    const anyAssumption = assumptions.some((a) => a.source === 'ESTIMATE_ASSUMPTION' && a.scope !== 'project') || project.mode === 'QUICK_AREA';
    gate = allVerified && !anyAssumption ? 'VERIFIED_ESTIMATE' : 'PROVISIONAL';
  }
  const productionAllowed = gate === 'VERIFIED_ESTIMATE' && project.mode === 'DETAILED' && usedRecipes.every((r) => r.productionAllowed);

  const totals: EstimateResult['totals'] = {
    knownMaterials: knownMaterials.toFixed(2),
    materialsComplete,
    materialsByCategory: Object.fromEntries(Object.entries(byCat).map(([k, v2]) => [k, money(v2).toFixed(2)])),
    supplierDiscount: supplierDiscount.toFixed(2),
    labor: labor.toFixed(2),
    transport: transport.toFixed(2),
    otherCosts: other.toFixed(2),
    overhead: overhead.toFixed(2),
    baseCost: money(baseCost).toFixed(2),
    contingency: contingency.toFixed(2),
    costWithContingency: money(cwc).toFixed(2),
    sellingNet: complete ? knownSelling.toFixed(2) : null,
    knownSellingNet: knownSelling.toFixed(2),
    tax: complete ? tax.toFixed(2) : null,
    sellingTotal: complete ? money(knownSelling.plus(tax)).toFixed(2) : null,
    profit: complete ? money(knownSelling.minus(cwc)).toFixed(2) : null,
    costPerM2: complete && denom.gt(0) ? moneyStr(cwc.div(denom)) : null,
    sellPerM2: complete && denom.gt(0) ? moneyStr(knownSelling.div(denom)) : null,
    sellPerOpening: complete && modeledCount > 0 ? moneyStr(knownSelling.div(modeledCount)) : null,
    areaDenominatorM2: qty(denom).toFixed(),
    missingLines,
  };

  const hashInput = JSON.stringify({ project: { ...project, updatedAt: undefined }, prices: priceSnapshot, recipes: usedRecipes.map((r) => [r.id, r.version, r.updatedAt]), asOf: opt.asOf, engine: ENGINE_VERSION });
  return {
    engineVersion: ENGINE_VERSION,
    inputHash: fnv1a(hashInput),
    createdAt: opt.now,
    projectId: project.id,
    mode: project.mode,
    gate,
    requestedAreaM2: reqArea ? reqArea.toFixed() : null,
    modeledAreaM2: qty(modeledArea).toFixed(),
    theoreticalCount: quick ? quick.theoreticalCount : null,
    modeledCount,
    areaVarianceM2: reqArea ? qty(modeledArea.minus(reqArea)).toFixed() : null,
    openings,
    lines: outLines,
    cutPlans,
    totals,
    diagnostics: dedupeDiags(diags),
    assumptions: dedupeAssumptions(assumptions),
    priceSnapshot,
    productionAllowed,
  };
}

function dedupeDiags(d: Diagnostic[]): Diagnostic[] {
  const seen = new Set<string>();
  return d.filter((x) => {
    const k = JSON.stringify([x.severity, x.code, x.params]);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
function dedupeAssumptions(a: AssumptionEntry[]): AssumptionEntry[] {
  const seen = new Set<string>();
  return a.filter((x) => {
    const k = `${x.scope}|${x.name}|${x.value}|${x.source}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// --------------------------------------------------------------- per-line collection
function collectLine(project: Project, cat: CatalogSnapshot, line: OpeningLine, recipe: Recipe, groups: Map<string, Group>, diags: Diagnostic[], assumptions: AssumptionEntry[], iguAcc: { areaM2: Decimal }) {
  const overrides = project.paramOverrides[recipe.id] ?? {};
  const params = new Map<string, number | null>();
  // With the owner's quick setup, a missing value falls back to the template's suggested hint,
  // always recorded as an ESTIMATE_ASSUMPTION (the estimate can then be PROVISIONAL at best).
  const autoSuggested = project.settings.useSuggestedRecipeValues === true;
  for (const prm of recipe.params) {
    const o = overrides[prm.name];
    const auto = !o && prm.value == null && autoSuggested && prm.suggested != null;
    const val = o ? o.value : auto ? prm.suggested : prm.value;
    params.set(prm.name, val);
    const source = o ? o.source : auto ? 'ESTIMATE_ASSUMPTION' : prm.value != null ? prm.source ?? 'ESTIMATE_ASSUMPTION' : 'MISSING';
    const evidence = o ? o.note || null : auto ? 'قيمة مقترحة تلقائياً (تجهيز سريع)' : prm.evidence;
    assumptions.push({ name: prm.name, labelAr: prm.labelAr, value: val == null ? '—' : String(val), unit: prm.unit, source, evidence, scope: recipe.nameAr });
  }
  const layers = glassLayers(line);
  const vars: Scope = new Map([
    ['W', D(line.widthMm)],
    ['H', D(line.heightMm)],
    ['glass_leaves', D(line.glassLeaves)],
    ['screen_leaves', D(line.screen.type === 'none' ? 0 : line.screenLeaves)],
    ['leaf_count', D(line.glassLeaves + (line.screen.type === 'none' ? 0 : line.screenLeaves))],
    ['track_count', D(line.tracks)],
    ['glass_layers', D(layers)],
    ['glass_total_thickness', D(0)],
    ['has_screen', D(line.screen.type === 'none' ? 0 : 1)],
    ['perimeter_mm', D(2 * (line.widthMm + line.heightMm))],
    ['area_m2', D(line.widthMm).times(line.heightMm).div(1e6)],
  ]);
  // glass total thickness when panes are known
  const thk = line.glazing.paneMaterialIds.map((id) => cat.materials.find((m) => m.id === id)?.thicknessMm ?? null);
  if (thk.every((t) => t != null) && line.glazing.gapsMm.every((g) => g != null)) vars.set('glass_total_thickness', D(sum([...thk, ...line.glazing.gapsMm].map((x) => D(x as number)))));

  const failedDerived = new Map<string, string>();
  const { order } = orderDerived(recipe.derived);
  for (const name of order) {
    const d = recipe.derived.find((x) => x.name === name)!;
    const blockedBy = [...exprRefs(d.expr)].find((r) => failedDerived.has(r));
    if (blockedBy) {
      failedDerived.set(name, failedDerived.get(blockedBy)!);
      continue;
    }
    try {
      vars.set(name, evalExpr(d.expr, vars, params));
    } catch (e) {
      if (e instanceof MissingParamError) failedDerived.set(name, e.param);
      else if (e instanceof DslError) {
        diags.push({ severity: 'blocking', code: 'formula_error', params: { code: line.code, detail: e.detail } });
        failedDerived.set(name, '__error__');
      } else throw e;
    }
  }

  const evalC = (e: Expr | undefined, fallback?: Decimal) => {
    if (!e) return fallback ?? null;
    const blocked = [...exprRefs(e)].find((r) => failedDerived.has(r));
    if (blocked) throw new MissingParamError(failedDerived.get(blocked)!);
    return evalExpr(e, vars, params);
  };

  for (const c of recipe.components) {
    try {
      if (c.condition && evalC(c.condition)!.isZero()) continue;
      const count = evalC(c.count)!;
      if (count.isNeg()) {
        diags.push({ severity: 'blocking', code: 'negative_count', params: { code: line.code, component: c.labelAr } });
        continue;
      }
      if (count.isZero()) continue;
      addComponent(cat, line, c, count, groups, diags, evalC, layers);
    } catch (e) {
      if (e instanceof MissingParamError) {
        const prm = recipe.params.find((x) => x.name === e.param);
        diags.push({ severity: 'error', code: 'missing_recipe_parameter', params: { code: line.code, component: c.labelAr, param: prm?.labelAr ?? e.param, recipe: recipe.nameAr } });
        // keep a visible missing line for the component so totals cannot look complete
        const key = `missingparam:${recipe.id}:${c.id}`;
        if (!groups.has(key)) groups.set(key, { key, role: c.role, material: null, resolution: 'missing', candidates: [], colorGroup: line.colorGroup, need: { kind: 'hardware', quantity: ZERO, unit: 'piece' }, openings: new Map(), trace: [`missing parameter: ${e.param}`], label: `${c.labelAr} — ${prm?.labelAr ?? e.param}` });
        groups.get(key)!.openings.set(line.code, (groups.get(key)!.openings.get(line.code) ?? 0) + line.qty);
      } else if (e instanceof DslError) diags.push({ severity: 'blocking', code: 'formula_error', params: { code: line.code, component: c.labelAr, detail: e.detail } });
      else throw e;
    }
  }

  // IGU assembly components for raw double/triple glazing
  if (line.glazing.mode === 'RAW_ASSEMBLY' && layers > 1) {
    const glassComps = recipe.components.filter((c) => c.kind === 'glass');
    let perimM = ZERO;
    let units = ZERO;
    for (const c of glassComps) {
      try {
        if (c.condition && evalC(c.condition)!.isZero()) continue;
        const n = evalC(c.count)!;
        const w = evalC(c.widthMm)!;
        const h = evalC(c.heightMm)!;
        perimM = perimM.plus(n.times(2).times(w.plus(h)).div(1000));
        units = units.plus(n);
        iguAcc.areaM2 = iguAcc.areaM2.plus(n.times(w).times(h).div(1e6).times(line.qty));
      } catch {
        /* already reported */
      }
    }
    if (units.gt(0)) {
      const gaps = layers - 1;
      const per = perimM.times(line.qty).times(gaps);
      const items: [string, Decimal, Unit][] = [
        ['igu_spacer', per, 'm'],
        ['igu_sealant_primary', per.times(2), 'm'],
        ['igu_sealant_secondary', per, 'm'],
        ['igu_desiccant', per, 'm'],
        ['igu_corner_key', units.times(line.qty).times(4 * gaps), 'piece'],
      ];
      for (const [role, q, u] of items) addQty(cat, line, role, 'igu', q, u, groups, `IGU ${role}: ${qty(q).toFixed()} ${u}`);
      assumptions.push({ name: 'igu_consumption_convention', labelAr: 'معدلات استهلاك تجميع الزجاج الدبل (سبيسر/لاصق/ماصة = محيط اللوح لكل فراغ، لاصق أولي ×2، 4 زوايا لكل فراغ)', value: 'convention', unit: '', source: 'ESTIMATE_ASSUMPTION', evidence: null, scope: 'IGU' });
    }
  }
}

function addQty(cat: CatalogSnapshot, line: OpeningLine, role: string, kind: QtyNeed['kind'], q: Decimal, unit: Unit, groups: Map<string, Group>, trace: string) {
  const res = resolveRole(cat, role, line.systemId, line.colorGroup);
  const key = res.kind === 'ok' ? `${kind}:${res.material.id}:${unit}` : `${kind}:${res.kind}:${role}:${line.systemId}:${line.colorGroup}:${unit}`;
  const g: Group = groups.get(key) ?? {
    key,
    role,
    material: res.kind === 'ok' ? res.material : null,
    resolution: res.kind,
    candidates: res.kind === 'ambiguous' ? res.candidates.map((m) => `${m.code ?? ''} ${m.nameAr}`.trim()) : [],
    colorGroup: line.colorGroup,
    need: { kind, quantity: ZERO, unit } as QtyNeed,
    openings: new Map(),
    trace: [],
  };
  (g.need as QtyNeed).quantity = (g.need as QtyNeed).quantity.plus(q);
  g.openings.set(line.code, (g.openings.get(line.code) ?? 0) + line.qty);
  if (g.trace.length < 40) g.trace.push(`${line.code}: ${trace}`);
  groups.set(key, g);
}

function addComponent(cat: CatalogSnapshot, line: OpeningLine, c: RecipeComponent, count: Decimal, groups: Map<string, Group>, diags: Diagnostic[], evalC: (e: Expr | undefined, f?: Decimal) => Decimal | null, layers: number) {
  if (PIECE_KINDS.has(c.kind)) {
    if (!isInt(count)) {
      diags.push({ severity: 'blocking', code: 'non_integer_count', params: { code: line.code, component: c.labelAr, value: count.toFixed() } });
      return;
    }
    const len = evalC(c.lengthMm)!;
    if (len.lte(0)) {
      diags.push({ severity: 'blocking', code: 'invalid_dimension', params: { code: line.code, component: c.labelAr, value: len.toFixed() } });
      return;
    }
    const res = resolveRole(cat, c.role, line.systemId, line.colorGroup);
    const key = res.kind === 'ok' ? `${c.kind}:${res.material.id}` : `${c.kind}:${res.kind}:${c.role}:${line.systemId}:${line.colorGroup}`;
    const g: Group = groups.get(key) ?? { key, role: c.role, material: res.kind === 'ok' ? res.material : null, resolution: res.kind, candidates: res.kind === 'ambiguous' ? res.candidates.map((m) => `${m.code ?? ''} ${m.nameAr}`.trim()) : [], colorGroup: line.colorGroup, need: { kind: c.kind, pieces: [] } as ProfileNeed, openings: new Map(), trace: [] };
    const lengthMm = Number(len.toDecimalPlaces(1).toFixed(1));
    const n = count.toNumber() * line.qty;
    const need = g.need as ProfileNeed;
    for (let i = 0; i < n; i++) need.pieces.push({ id: `${line.code}/${c.id}/${String(need.pieces.length + 1).padStart(5, '0')}`, lengthMm, label: `${line.code} ${c.labelAr}`, angle: c.cutAngle ?? null });
    g.openings.set(line.code, (g.openings.get(line.code) ?? 0) + line.qty);
    if (g.trace.length < 40) g.trace.push(`${line.code}: ${c.labelAr} — ${count.toFixed()} × ${lengthMm} مم × ${line.qty} فتحة`);
    groups.set(key, g);
    return;
  }
  if (c.kind === 'glass') {
    if (!isInt(count)) {
      diags.push({ severity: 'blocking', code: 'non_integer_count', params: { code: line.code, component: c.labelAr, value: count.toFixed() } });
      return;
    }
    const w = evalC(c.widthMm)!;
    const h = evalC(c.heightMm)!;
    if (w.lte(0) || h.lte(0)) {
      diags.push({ severity: 'blocking', code: 'invalid_glass_size', params: { code: line.code, w: w.toFixed(), h: h.toFixed() } });
      return;
    }
    const unitArea = w.times(h).div(1e6);
    const panes = count.times(line.qty);
    const area = unitArea.times(panes);
    const gl = line.glazing;
    const addGlass = (key: string, materialId: string | null, role: string, layerArea: Decimal, nPanes: number, label: string) => {
      let mat = materialId ? cat.materials.find((m) => m.id === materialId && !m.archived) ?? null : null;
      let res: ReturnType<typeof resolveRole> | null = null;
      if (!materialId) {
        // No glass chosen on the opening: use the item linked to (or the only item tagged with) this role.
        res = resolveRole(cat, role, line.systemId, null);
        if (res.kind === 'ok') {
          mat = res.material;
          key = `${key.replace(/:missing.*$/, '')}:${mat.id}`;
        } else key = `${key}:${res.kind}`;
      }
      const g: Group = groups.get(key) ?? { key, role, material: mat, resolution: mat ? 'ok' : res?.kind === 'ambiguous' ? 'ambiguous' : 'missing', candidates: res?.kind === 'ambiguous' ? res.candidates.map((m) => m.nameAr) : [], colorGroup: null, need: { kind: 'glass', areaM2: ZERO, panes: 0 } as GlassNeed, openings: new Map(), trace: [] };
      const need = g.need as GlassNeed;
      need.areaM2 = need.areaM2.plus(layerArea);
      need.panes += nPanes;
      g.openings.set(line.code, (g.openings.get(line.code) ?? 0) + line.qty);
      if (g.trace.length < 40) g.trace.push(`${line.code}: ${label} ${w.toFixed(1)}×${h.toFixed(1)} مم × ${panes.toFixed()} لوح`);
      groups.set(key, g);
    };
    if (gl.mode === 'READY_MADE') {
      addGlass(`glass:ready:${gl.readyMadeMaterialId ?? 'missing'}`, gl.readyMadeMaterialId, 'glass_igu_ready', area, panes.toNumber(), 'وحدة زجاج جاهزة');
    } else {
      for (let i = 0; i < layers; i++) {
        const mid = gl.paneMaterialIds[i] ?? null;
        addGlass(mid ? `glass:raw:${mid}` : `glass:raw:missing:L${i}`, mid, 'glass_pane', area, panes.toNumber(), `لوح طبقة ${i + 1}`);
      }
    }
    return;
  }
  if (c.kind === 'mesh') {
    if (!isInt(count)) {
      diags.push({ severity: 'blocking', code: 'non_integer_count', params: { code: line.code, component: c.labelAr, value: count.toFixed() } });
      return;
    }
    const w = evalC(c.widthMm)!;
    const h = evalC(c.heightMm)!;
    if (w.lte(0) || h.lte(0)) {
      diags.push({ severity: 'blocking', code: 'invalid_dimension', params: { code: line.code, component: c.labelAr, value: `${w.toFixed()}×${h.toFixed()}` } });
      return;
    }
    let mat: Material | null = null;
    let res: ReturnType<typeof resolveRole> | null = null;
    if (line.screen.meshMaterialId) mat = cat.materials.find((m) => m.id === line.screen.meshMaterialId && !m.archived) ?? null;
    else {
      res = resolveRole(cat, line.screen.type === 'pleated' ? 'mesh_pleated' : c.role, line.systemId, line.colorGroup);
      if (res.kind === 'ok') mat = res.material;
    }
    const key = mat ? `mesh:${mat.id}` : `mesh:${res?.kind ?? 'missing'}:${c.role}`;
    const g: Group = groups.get(key) ?? { key, role: c.role, material: mat, resolution: mat ? 'ok' : res?.kind === 'ambiguous' ? 'ambiguous' : 'missing', candidates: res?.kind === 'ambiguous' ? res.candidates.map((m) => m.nameAr) : [], colorGroup: null, need: { kind: 'mesh', rects: [] } as MeshNeed, openings: new Map(), trace: [] };
    const need = g.need as MeshNeed;
    const n = count.toNumber() * line.qty;
    for (let i = 0; i < n; i++) need.rects.push({ id: `${line.code}/${c.id}/${need.rects.length + 1}`, widthMm: Number(w.toFixed(1)), heightMm: Number(h.toFixed(1)), label: line.code });
    g.openings.set(line.code, (g.openings.get(line.code) ?? 0) + line.qty);
    if (g.trace.length < 40) g.trace.push(`${line.code}: ${c.labelAr} ${w.toFixed(1)}×${h.toFixed(1)} مم × ${n}`);
    groups.set(key, g);
    return;
  }
  // hardware / consumables: quantity in base unit
  const q = (evalC(c.quantity, count) ?? count).times(line.qty);
  const unit: Unit = c.quantityUnit ?? 'piece';
  addQty(cat, line, c.role, c.kind === 'consumable' ? 'consumable' : 'hardware', q, unit, groups, `${c.labelAr}: ${qty(q).toFixed()} ${unit}`);
  void layers;
}

export type { PriceRecord };
export { str };
