// Quick setup: one owner action that fills the gaps that stop fast sales quoting with approximate,
// clearly labelled assumptions. It never overwrites a value the owner (or a document) supplied.
// planQuickSetup() lists every change; applyQuickSetup() applies exactly that list in one transaction.
import type { WinxDb } from '../data/db';
import type { AppSettings } from '../data/records';
import { defaultAppSettings } from '../data/seed';
import { D } from '../domain/money';
import { effectivePrice, pickRecipe, resolveRole } from '../domain/catalog';
import type { GlazingSpec, Material } from '../domain/types';
import { QUICK_CUTTING, QUICK_LINK_RULES, QUICK_MESH_ROLL_LENGTH_MM, QUICK_PIECE_LENGTH_MM, QUICK_STEEL_KG_PER_M, rollLengthFromName, rollWidthFromName } from '../domain/quickDefaults';
import { createMaterial, setPrice, setRoleMapping, updateMaterial } from './catalog';
const nowIso = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

export type QuickGlassChoice = 'single' | 'double_ready';

export interface QuickSetupInput {
  glassChoice: QuickGlassChoice;
  /** Owner's glass price per m² — creates a glass item when no glass item for the chosen type exists. */
  glassPricePerM2?: string | null;
  glassNameAr?: string | null;
}

export type QuickAction =
  | { kind: 'setting'; key: 'kerfMm' | 'endTrimMm' | 'useSuggestedRecipeValues' | 'lineDefaults'; labelAr: string; value: string; noteAr: string }
  | { kind: 'material'; materialId: string; field: 'kgPerM' | 'rollWidthMm' | 'rollLengthMm' | 'stockLengthMm'; itemAr: string; labelAr: string; value: string; noteAr: string; assumed: boolean }
  | { kind: 'link'; systemId: string; systemAr: string; role: string; roleAr: string; colorGroup: string | null; materialId: string; itemAr: string; noteAr: string }
  | { kind: 'glass'; nameAr: string; role: 'glass_pane' | 'glass_igu_ready'; price: string; noteAr: string };

export interface QuickPlan {
  actions: QuickAction[];
  /** Projects whose empty cutting settings will be filled and that start using suggested recipe values. */
  projectsUpdated: number;
  glassRole: 'glass_pane' | 'glass_igu_ready';
  glassExists: boolean;
}

function glazingFor(choice: QuickGlassChoice): GlazingSpec {
  return choice === 'single'
    ? { type: 'single', mode: 'RAW_ASSEMBLY', paneMaterialIds: [null], gapsMm: [], readyMadeMaterialId: null }
    : { type: 'double', mode: 'READY_MADE', paneMaterialIds: [null, null], gapsMm: [null], readyMadeMaterialId: null };
}

const settingsOf = (db: WinxDb): AppSettings => db.appSettings ?? defaultAppSettings();

export function planQuickSetup(db: WinxDb, input: QuickSetupInput, asOf = today()): QuickPlan {
  const actions: QuickAction[] = [];
  const app = settingsOf(db);
  const cs = app.defaultCostSettings;
  if (cs.kerfMm == null) actions.push({ kind: 'setting', key: 'kerfMm', labelAr: 'سمك سلاح المنشار', value: `${QUICK_CUTTING.kerfMm} مم`, noteAr: QUICK_CUTTING.noteAr });
  if (cs.endTrimMm == null) actions.push({ kind: 'setting', key: 'endTrimMm', labelAr: 'تشذيب طرفي العود', value: `${QUICK_CUTTING.endTrimMm} مم`, noteAr: QUICK_CUTTING.noteAr });
  if (!cs.useSuggestedRecipeValues) actions.push({ kind: 'setting', key: 'useSuggestedRecipeValues', labelAr: 'قيم قواعد التصنيع الناقصة', value: 'القيم المقترحة تلقائياً', noteAr: 'تُسجّل كافتراض في كل مقايسة — قيم مصنعك تحل محلها عند إدخالها' });
  actions.push({
    kind: 'setting',
    key: 'lineDefaults',
    labelAr: 'الفتحة الجديدة',
    value: input.glassChoice === 'single' ? 'زجاج سنجل + ضلفة سلك جرار' : 'زجاج دبل جاهز + ضلفة سلك جرار',
    noteAr: 'يمكن تغييرها لكل فتحة',
  });

  // ---------------------------------------------------------------- glass item
  const glassRole = input.glassChoice === 'single' ? 'glass_pane' : 'glass_igu_ready';
  const mats = db.materials.list().filter((m) => !m.archived);
  const glassExists = mats.some((m) => m.role === glassRole);
  const price = (input.glassPricePerM2 ?? '').trim().replace(/,/g, '');
  if (!glassExists && price) {
    if (!D(price).isFinite() || D(price).lte(0)) throw new Error('invalid_price');
    actions.push({ kind: 'glass', nameAr: input.glassNameAr?.trim() || (glassRole === 'glass_pane' ? 'زجاج سادة' : 'زجاج دبل جاهز'), role: glassRole, price: D(price).toFixed(), noteAr: 'سعرك للمتر المربع' });
  }

  // ---------------------------------------------------------------- item data gaps
  const priceUnit = (m: Material) => effectivePrice(db.prices.list({ material_id: m.id }), m.id, asOf)?.unit ?? null;
  for (const m of mats) {
    if (m.category === 'reinforcement' && m.kgPerM == null && priceUnit(m) === 'kg') {
      actions.push({ kind: 'material', materialId: m.id, field: 'kgPerM', itemAr: m.nameAr, labelAr: 'وزن المتر', value: QUICK_STEEL_KG_PER_M.value, noteAr: QUICK_STEEL_KG_PER_M.noteAr, assumed: true });
    }
  }
  // mesh rolls: width from the printed name; length stated in the name, or inferred from a roll of the
  // same list that states it (same price per m²), or a common fallback
  const rolls = mats.filter((m) => /لفة|لفه/.test(m.nameAr) && /سلك/.test(m.nameAr) && priceUnit(m) === 'roll');
  const ref = rolls
    .map((m) => ({ m, w: m.rollWidthMm ?? rollWidthFromName(m.nameAr), l: m.rollLengthMm ?? rollLengthFromName(m.nameAr), p: effectivePrice(db.prices.list({ material_id: m.id }), m.id, asOf)?.price }))
    .find((x) => x.w && x.l && x.p);
  const perM2 = ref ? D(ref.p!).div(D(ref.w!).div(1000).times(D(ref.l!).div(1000))) : null;
  for (const m of rolls) {
    const w = rollWidthFromName(m.nameAr);
    if (m.rollWidthMm == null && w) actions.push({ kind: 'material', materialId: m.id, field: 'rollWidthMm', itemAr: m.nameAr, labelAr: 'عرض اللفة', value: String(w), noteAr: 'من اسم الصنف في القائمة', assumed: false });
    if (m.rollLengthMm == null) {
      const stated = rollLengthFromName(m.nameAr);
      if (stated) {
        actions.push({ kind: 'material', materialId: m.id, field: 'rollLengthMm', itemAr: m.nameAr, labelAr: 'طول اللفة', value: String(stated), noteAr: 'مكتوب في اسم الصنف في القائمة', assumed: false });
        continue;
      }
      const width = m.rollWidthMm ?? w;
      const p = effectivePrice(db.prices.list({ material_id: m.id }), m.id, asOf)?.price;
      let value = QUICK_MESH_ROLL_LENGTH_MM.value;
      let note = QUICK_MESH_ROLL_LENGTH_MM.noteAr;
      if (perM2 && width && p && ref) {
        const lenM = D(p).div(D(width).div(1000)).div(perM2);
        const rounded = lenM.toDecimalPlaces(0);
        if (rounded.gt(0) && lenM.minus(rounded).abs().lte(rounded.times('0.02'))) {
          value = rounded.times(1000).toNumber();
          note = `مستنتج: نفس سعر المتر المربع للفة «${ref.m.nameAr}» — عدّله من بطاقة اللفة`;
        }
      }
      actions.push({ kind: 'material', materialId: m.id, field: 'rollLengthMm', itemAr: m.nameAr, labelAr: 'طول اللفة', value: String(value), noteAr: note, assumed: true });
    }
  }
  // items sold per piece that a recipe counts in metres
  const metreRoles = new Set(db.recipes.list().flatMap((r) => r.components.filter((c) => c.quantityUnit === 'm').map((c) => c.role)));
  for (const m of mats) {
    if (m.role && metreRoles.has(m.role) && m.stockLengthMm == null && priceUnit(m) === 'piece') {
      actions.push({ kind: 'material', materialId: m.id, field: 'stockLengthMm', itemAr: m.nameAr, labelAr: 'طول القطعة', value: String(QUICK_PIECE_LENGTH_MM.value), noteAr: QUICK_PIECE_LENGTH_MM.noteAr, assumed: true });
    }
  }

  // ---------------------------------------------------------------- item links per system
  const cat = db.catalogSnapshot();
  const brandOf = new Map(cat.systems.map((s) => [s.id, s.brandId]));
  for (const sys of cat.systems) {
    if (sys.family === 'complementary') continue;
    const recipe = pickRecipe(cat, sys.id, sys.family, null);
    if (!recipe) continue;
    const roles = new Map<string, string>();
    for (const c of recipe.components) if (c.kind !== 'glass') roles.set(c.role, c.labelAr);
    for (const [role, roleAr] of roles) {
      const rule = QUICK_LINK_RULES.find((r) => r.role === role);
      if (!rule) continue;
      const colours = cat.colors.length ? cat.colors.map((c) => c.id) : [null];
      const open = colours.filter((col) => resolveRole(cat, role, sys.id, col).kind !== 'ok');
      if (!open.length) continue;
      // one colour-free link when nothing resolves; otherwise only the colours that do not resolve,
      // so items that already resolve for a colour are left alone
      const linkColours: (string | null)[] = open.length === colours.length ? [null] : open;
      let pick: Material | null = null;
      for (const re of rule.patterns) {
        const hits = mats.filter((m) => re.test(m.nameAr.trim()));
        const tiers = [hits.filter((m) => m.systemId === sys.id), hits.filter((m) => m.brandId === brandOf.get(sys.id)), hits.filter((m) => m.brandId == null), rule.anyBrand ? hits : []];
        const tier = tiers.find((t) => t.length);
        if (tier) {
          pick = [...tier].sort((a, b) => a.nameAr.localeCompare(b.nameAr, 'ar') || a.id.localeCompare(b.id))[0];
          break;
        }
      }
      if (pick) for (const colorGroup of linkColours) actions.push({ kind: 'link', systemId: sys.id, systemAr: sys.nameAr, role, roleAr, colorGroup, materialId: pick.id, itemAr: pick.nameAr, noteAr: rule.noteAr });
    }
  }

  const projectsUpdated = db.projects.list().filter((p) => p.settings.kerfMm == null || p.settings.endTrimMm == null || !p.settings.useSuggestedRecipeValues).length;
  return { actions, projectsUpdated, glassRole, glassExists };
}

export interface QuickApplyReport {
  settings: number;
  materials: number;
  links: number;
  glassCreated: boolean;
  projects: number;
}

export function applyQuickSetup(db: WinxDb, input: QuickSetupInput, plan: QuickPlan, now = nowIso()): QuickApplyReport {
  const rep: QuickApplyReport = { settings: 0, materials: 0, links: 0, glassCreated: false, projects: 0 };
  db.tx(() => {
    const app = settingsOf(db);
    const cs = { ...app.defaultCostSettings };
    for (const a of plan.actions) {
      if (a.kind !== 'setting') continue;
      if (a.key === 'kerfMm') cs.kerfMm = QUICK_CUTTING.kerfMm;
      if (a.key === 'endTrimMm') cs.endTrimMm = QUICK_CUTTING.endTrimMm;
      if (a.key === 'useSuggestedRecipeValues') cs.useSuggestedRecipeValues = true;
      rep.settings++;
    }
    const lineDefaults = { glazing: glazingFor(input.glassChoice), screen: { type: 'sliding' as const, count: 1, meshMaterialId: null }, glassLeaves: 2, screenLeaves: 1 };
    db.setSetting('app', { ...app, defaultCostSettings: cs, lineDefaults, quickSetupAppliedAt: now });

    // the owner's existing projects get the same gap-filling (their own values are kept)
    for (const p of db.projects.list()) {
      const s = p.settings;
      if (s.kerfMm != null && s.endTrimMm != null && s.useSuggestedRecipeValues) continue;
      db.projects.put({ ...p, settings: { ...s, kerfMm: s.kerfMm ?? cs.kerfMm, endTrimMm: s.endTrimMm ?? cs.endTrimMm, useSuggestedRecipeValues: true }, updatedAt: now });
      rep.projects++;
    }

    const byMat = new Map<string, Extract<QuickAction, { kind: 'material' }>[]>();
    for (const a of plan.actions) if (a.kind === 'material') byMat.set(a.materialId, [...(byMat.get(a.materialId) ?? []), a]);
    for (const [id, acts] of byMat) {
      const m = db.materials.get(id);
      if (!m) continue;
      const patch: Partial<Material> = {};
      const assumed: Record<string, unknown> = { ...((m.attrs?.assumed as Record<string, unknown>) ?? {}) };
      for (const a of acts) {
        if (m[a.field] != null) continue; // filled meanwhile: keep the owner's value
        if (a.field === 'kgPerM') patch.kgPerM = a.value;
        else patch[a.field] = Number(a.value);
        if (a.field === 'stockLengthMm') patch.stockLengthStatus = 'unknown';
        if (a.assumed) assumed[a.field] = { source: 'ESTIMATE_ASSUMPTION', note: a.noteAr, at: now };
      }
      if (!Object.keys(patch).length) continue;
      updateMaterial(db, id, { ...patch, attrs: { ...m.attrs, assumed } });
      rep.materials++;
    }

    for (const a of plan.actions) {
      if (a.kind === 'link') {
        setRoleMapping(db, { systemId: a.systemId, role: a.role, colorGroup: a.colorGroup, materialId: a.materialId });
        rep.links++;
      }
      if (a.kind === 'glass') {
        const g = createMaterial(db, { nameAr: a.nameAr, category: 'glass', role: a.role, saleUnit: 'm2', notes: 'أضيف من التجهيز السريع' }, now);
        setPrice(db, g.id, { price: a.price, unit: 'm2', source: 'OWNER_INPUT', note: 'التجهيز السريع' }, now);
        rep.glassCreated = true;
      }
    }
    db.logAudit({ entity: 'settings', entityId: 'quick_setup', action: 'update', summary: `تجهيز سريع: ${rep.settings} إعداد، ${rep.materials} صنف، ${rep.links} ربط` });
  });
  return rep;
}
