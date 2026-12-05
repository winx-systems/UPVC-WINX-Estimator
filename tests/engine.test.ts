import { describe, expect, it } from 'vitest';
import { runEstimate } from '../src/domain/engine';
import { quickCounts } from '../src/domain/quick';
import { checkConservation, optimizeCuts, packRoll } from '../src/domain/cutting';
import { applySupplierDiscount, packPurchase, rawGlassCost, readyMadeGlassCost, sellingPrice } from '../src/domain/pricing';
import { evalExpr, validateRecipe, MissingParamError } from '../src/domain/dsl';
import { instantiateTemplate, templateForFamily } from '../src/domain/recipeTemplates';
import { line, mat, price, project, settings, syntheticCatalog, suggestedOverrides } from './fixtures';
import { D } from '../src/domain/money';

const OPT = { asOf: '2026-12-01', now: '2026-12-01T10:00:00Z' };
const meta = { materialId: 'x', materialName: 'x', code: null, colorGroup: null };

describe('quick area (T01/T02)', () => {
  it('T01: 195 m², 1500×2000 -> 65 units, 195 m² modeled', () => {
    const r = quickCounts({ requestedAreaM2: '195', averageWidthMm: 1500, averageHeightMm: 2000, rounding: 'CEILING' }, []);
    expect(r.perLine[0].avgAreaM2).toBe('3');
    expect(r.modeledCount).toBe(65);
    expect(r.modeledAreaM2).toBe('195');
    expect(r.varianceM2).toBe('0');
  });
  it('T02: 196 m² -> 66 units, 198 modeled, 2 m² variance, requested kept', () => {
    const r = quickCounts({ requestedAreaM2: '196', averageWidthMm: 1500, averageHeightMm: 2000, rounding: 'CEILING' }, []);
    expect(r.modeledCount).toBe(66);
    expect(r.modeledAreaM2).toBe('198');
    expect(r.varianceM2).toBe('2');
    expect(r.requestedAreaM2).toBe('196');
  });
  it('mix must sum to 100%', () => {
    const r = quickCounts({ requestedAreaM2: '100', averageWidthMm: 1000, averageHeightMm: 1000, rounding: 'CEILING' }, [
      { widthMm: 1000, heightMm: 1000, sharePct: '60' },
      { widthMm: 1000, heightMm: 1000, sharePct: '30' },
    ]);
    expect(r.error).toBe('mix_must_sum_100');
  });
});

describe('pricing rules', () => {
  it('T04: raw panes 155.48 × 2 × 1.05 × 650', () => {
    const r = rawGlassCost('155.48', 2, '5', '650');
    expect(r.areaM2.toFixed()).toBe('326.508');
    expect(r.cost.toFixed(2)).toBe('212230.20');
  });
  it('T05: ready-made double glass 10 m² × 1000 = 10000 (no ×2)', () => {
    expect(readyMadeGlassCost('10', '0', '1000').toFixed(2)).toBe('10000.00');
  });
  it('T19: per-1000 pack 339.14, need 1100 -> 2 packs 678.28', () => {
    const r = packPurchase(1100, 1000, '339.14');
    expect(r.packs).toBe(2);
    expect(r.cost.toFixed(2)).toBe('678.28');
  });
  it('T21: discount only on eligible -> 190', () => {
    const r = applySupplierDiscount([{ gross: '100', discountEligible: true }, { gross: '100', discountEligible: false }], '10');
    expect(r.net.toFixed(2)).toBe('190.00');
  });
  it('T22: margin vs markup 20% on 1000', () => {
    expect(sellingPrice('1000', 'MARGIN', '20').toFixed(2)).toBe('1250.00');
    expect(sellingPrice('1000', 'MARKUP', '20').toFixed(2)).toBe('1200.00');
    expect(() => sellingPrice('1000', 'MARGIN', '100')).toThrow();
  });
});

describe('cutting optimizer (T15–T18)', () => {
  const opt = { stockLengthMm: 6000, kerfMm: 3, trimMm: 0, minReusableRemnantMm: 300 };
  it('T15: 2000+2000+1500 kerf 3 -> one bar, 491 remainder, conservation', () => {
    const plan = optimizeCuts(
      [
        { id: 'a', lengthMm: 2000, label: 'a', angle: null },
        { id: 'b', lengthMm: 2000, label: 'b', angle: null },
        { id: 'c', lengthMm: 1500, label: 'c', angle: null },
      ],
      opt,
      meta,
    );
    expect(plan.newBars).toBe(1);
    expect(plan.bars[0].leftoverMm).toBe(491);
    expect(checkConservation(plan)).toBe(true);
  });
  it('T16: 6000 piece with kerf 3 is infeasible', () => {
    const plan = optimizeCuts([{ id: 'a', lengthMm: 6000, label: 'a', angle: null }], opt, meta);
    expect(plan.optimality).toBe('INFEASIBLE');
    expect(plan.infeasible).toHaveLength(1);
    expect(plan.bars).toHaveLength(0);
  });
  it('T18: eligible 2500 remnant is used for a 2000 piece', () => {
    const plan = optimizeCuts([{ id: 'a', lengthMm: 2000, label: 'a', angle: null }], { ...opt, remnants: [{ id: 'R1', lengthMm: 2500 }] }, meta);
    expect(plan.newBars).toBe(0);
    expect(plan.bars[0].source).toBe('remnant');
    expect(plan.bars[0].leftoverMm).toBe(497);
  });
  it('order invariance and every piece exactly once', () => {
    const pieces = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, lengthMm: 500 + ((i * 397) % 2500), label: '', angle: null }));
    const a = optimizeCuts(pieces, opt, meta);
    const b = optimizeCuts([...pieces].reverse(), opt, meta);
    expect(JSON.stringify(a.bars)).toBe(JSON.stringify(b.bars));
    const ids = a.bars.flatMap((x) => x.cuts.map((c) => c.pieceId)).sort();
    expect(ids).toEqual(pieces.map((p) => p.id).sort());
    expect(checkConservation(a)).toBe(true);
  });
  it('T20: mesh cut wider than roll without rotation is infeasible', () => {
    const r = packRoll([{ id: 'm', widthMm: 1600, heightMm: 1700, label: '' }], 1500, 20000, false);
    expect(r.feasible).toBe(false);
  });
});

describe('DSL safety (T25)', () => {
  it('rejects unknown operators and variables', () => {
    const r = instantiateTemplate(templateForFamily('fixed')!, { id: 'r', systemId: 's', key: 'k', status: 'DRAFT', now: '' });
    (r.components[0] as { count: unknown }).count = { op: 'eval', args: [{ lit: 1 }] };
    r.components[1].lengthMm = { var: 'process.exit' };
    const issues = validateRecipe(r).map((i) => i.code);
    expect(issues).toContain('expr_unknown_operator');
    expect(issues).toContain('expr_unknown_variable');
  });
  it('null parameters raise MissingParamError, division by zero rejected', () => {
    expect(() => evalExpr({ param: 'x' }, new Map(), new Map([['x', null]]))).toThrow(MissingParamError);
    expect(() => evalExpr({ op: 'div', args: [{ lit: 1 }, { lit: 0 }] }, new Map(), new Map())).toThrow();
  });
});

describe('engine end-to-end (synthetic TEST ONLY data)', () => {
  it('T03 + complete provisional estimate for 65 two-leaf sliding openings', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    const prj = project({ lines: [line({ systemId, qty: 65, glazing: { type: 'double', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId, glassId], gapsMm: [12], readyMadeMaterialId: null } })] });
    const r = runEstimate(prj, cat, OPT);
    expect(r.diagnostics.filter((d) => d.severity === 'blocking')).toEqual([]);
    expect(r.openings[0].glassLeaves * 65).toBe(130);
    expect(r.openings[0].screenLeaves * 65).toBe(65);
    expect(r.modeledAreaM2).toBe('195');
    expect(r.totals.missingLines).toBe(0);
    // raw IGU assembly consumption is a labelled convention -> provisional, not verified
    expect(r.gate).toBe('PROVISIONAL');
    expect(r.assumptions.map((a) => a.name)).toContain('igu_consumption_convention');
    const glassLines = r.lines.filter((l) => l.kind === 'glass');
    expect(glassLines).toHaveLength(1); // both layers share the same pane material -> grouped
    // panes: 130 leaves × 2 layers = 260 panes
    expect(r.cutPlans.every(checkConservation)).toBe(true);
    expect(glassLines[0].netQty).not.toBe('0');
    // deterministic hash
    expect(runEstimate(prj, cat, OPT).inputHash).toBe(r.inputHash);
    // single glazing with verified recipe + approved prices -> VERIFIED_ESTIMATE
    const single = project({ lines: [line({ systemId, qty: 2, glazing: { type: 'single', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId], gapsMm: [], readyMadeMaterialId: null } })] });
    const rs = runEstimate(single, cat, OPT);
    expect(rs.gate).toBe('VERIFIED_ESTIMATE');
    expect(rs.productionAllowed).toBe(true);
  });

  it('T07: missing IGU spacer price -> known subtotal only, INCOMPLETE', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    const spacer = cat.materials.find((m) => m.role === 'igu_spacer')!;
    cat.prices = cat.prices.filter((p) => p.materialId !== spacer.id);
    const prj = project({ lines: [line({ systemId, glazing: { type: 'double', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId, glassId], gapsMm: [12], readyMadeMaterialId: null } })] });
    const r = runEstimate(prj, cat, OPT);
    expect(r.gate).toBe('INCOMPLETE');
    expect(r.totals.sellingNet).toBeNull();
    expect(r.totals.materialsComplete).toBe(false);
    expect(Number(r.totals.knownMaterials)).toBeGreaterThan(0);
    expect(r.lines.find((l) => l.role === 'igu_spacer')!.status).toBe('missing_price');
  });

  it('T05 in engine: ready-made double glass priced once by area (no ×2, no IGU components)', () => {
    const { cat, systemId } = syntheticCatalog();
    const igu = mat({ nameAr: 'ready IGU', role: 'glass_igu_ready', category: 'glass', saleUnit: 'm2' });
    cat.materials.push(igu);
    cat.prices.push(price(igu, '1000', 'm2'));
    const prj = project({ settings: settings({ glassWastePct: '0' }), lines: [line({ systemId, glazing: { type: 'double', mode: 'READY_MADE', paneMaterialIds: [], gapsMm: [], readyMadeMaterialId: igu.id } })] });
    const r = runEstimate(prj, cat, OPT);
    const g = r.lines.filter((l) => l.kind === 'glass');
    expect(g).toHaveLength(1);
    expect(r.lines.some((l) => l.kind === 'igu')).toBe(false);
    expect(D(g[0].grossCost!).eq(D(g[0].netQty).times(1000).toDecimalPlaces(2))).toBe(true);
  });

  it('T08: fixed window has no moving hardware or mesh', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    const rf = instantiateTemplate(templateForFamily('fixed')!, { id: 'rf', systemId, key: 'syn.fixed', status: 'ESTIMATE_ONLY', now: '' });
    cat.recipes.push(rf);
    const prj = project({ lines: [line({ systemId, family: 'fixed', glassLeaves: 1, screenLeaves: 0, screen: { type: 'none', count: 0, meshMaterialId: null }, glazing: { type: 'single', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId], gapsMm: [], readyMadeMaterialId: null } })], paramOverrides: { rf: suggestedOverrides(rf) } });
    const r = runEstimate(prj, cat, OPT);
    const roles = r.lines.map((l) => l.role);
    for (const bad of ['sliding_lock', 'roller_set_single', 'mesh_fiber', 'screen_wheel', 'hinge']) expect(roles).not.toContain(bad);
    expect(r.gate).not.toBe('VERIFIED_ESTIMATE'); // estimate-only recipe with assumptions
  });

  it('T09: tilt & turn kit billed once per leaf, no duplicate components', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    const rt = instantiateTemplate(templateForFamily('tilt_turn')!, { id: 'rt', systemId, key: 'syn.tt', status: 'ESTIMATE_ONLY', now: '' });
    cat.recipes.push(rt);
    const prj = project({ lines: [line({ systemId, family: 'tilt_turn', glassLeaves: 1, screenLeaves: 0, qty: 3, screen: { type: 'none', count: 0, meshMaterialId: null }, glazing: { type: 'single', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId], gapsMm: [], readyMadeMaterialId: null } })], paramOverrides: { rt: suggestedOverrides(rt) } });
    const r = runEstimate(prj, cat, OPT);
    const kit = r.lines.filter((l) => l.role === 'tilt_turn_kit');
    expect(kit).toHaveLength(1);
    expect(kit[0].netQty).toBe('3');
    for (const dup of ['casement_lock', 'hinge', 'casement_strike']) expect(r.lines.map((l) => l.role)).not.toContain(dup);
  });

  it('T10: banda draft never allows production', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    const rb = instantiateTemplate(templateForFamily('banda')!, { id: 'rb', systemId, key: 'syn.banda', status: 'DRAFT', now: '' });
    cat.recipes.push(rb);
    const prj = project({ lines: [line({ systemId, family: 'banda', glassLeaves: 1, screenLeaves: 0, screen: { type: 'none', count: 0, meshMaterialId: null }, glazing: { type: 'single', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId], gapsMm: [], readyMadeMaterialId: null } })] });
    const r = runEstimate(prj, cat, OPT);
    expect(r.productionAllowed).toBe(false);
    expect(r.diagnostics.map((d) => d.code)).toContain('recipe_no_production');
    expect(r.diagnostics.map((d) => d.code)).toContain('missing_recipe_parameter');
  });

  it('T11/T41: two systems with different deductions give different cut lengths for same geometry', () => {
    const A = syntheticCatalog({ deductions: { frame_leaf_w_deduction_mm: 60 } });
    const B = syntheticCatalog({ deductions: { frame_leaf_w_deduction_mm: 90, weld_allowance_mm: 2.5 } });
    const geo = (sys: string, g: string) => project({ lines: [line({ systemId: sys, qty: 10, glazing: { type: 'double', mode: 'RAW_ASSEMBLY', paneMaterialIds: [g, g], gapsMm: [12], readyMadeMaterialId: null } })] });
    const ra = runEstimate(geo(A.systemId, A.glassId), A.cat, OPT);
    const rb = runEstimate(geo(B.systemId, B.glassId), B.cat, OPT);
    const lenA = ra.cutPlans.find((c) => c.materialName === 'SYN sash')!.bars[0].cuts.map((c) => c.lengthMm);
    const lenB = rb.cutPlans.find((c) => c.materialName === 'SYN sash')!.bars[0].cuts.map((c) => c.lengthMm);
    expect(lenA).not.toEqual(lenB);
  });

  it('T12: placeholder brand is blocked and never priced as zero', () => {
    const { cat, systemId } = syntheticCatalog();
    cat.brands[0].status = 'PLACEHOLDER';
    const r = runEstimate(project({ lines: [line({ systemId })] }), cat, OPT);
    expect(r.gate).toBe('BLOCKED');
    expect(r.totals.sellingNet).toBeNull();
  });

  it('T14: steel sold by kg without kg/m -> missing data, no inferred weight', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    cat.materials.find((m) => m.role === 'steel_frame')!.kgPerM = null;
    const r = runEstimate(project({ lines: [line({ systemId, glazing: { type: 'double', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId, glassId], gapsMm: [12], readyMadeMaterialId: null } })] }), cat, OPT);
    const st = r.lines.find((l) => l.role === 'steel_frame')!;
    expect(st.status).toBe('missing_data');
    expect(st.netCost).toBeNull();
    expect(r.diagnostics.map((d) => d.code)).toContain('missing_kg_per_m');
    expect(r.gate).toBe('INCOMPLETE');
  });

  it('T17: same role, different colours are never on the same bar', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    const wood = cat.materials.filter((m) => m.category === 'profile').map((m) => ({ ...m, id: m.id + '-wood', colorGroup: 'wood' }));
    cat.materials.push(...wood);
    cat.prices.push(...wood.map((m) => price(m, '1000', 'bar')));
    const g = { type: 'double' as const, mode: 'RAW_ASSEMBLY' as const, paneMaterialIds: [glassId, glassId], gapsMm: [12], readyMadeMaterialId: null };
    const r = runEstimate(project({ lines: [line({ code: 'A', systemId, glazing: g }), line({ code: 'B', systemId, colorGroup: 'wood', glazing: g })] }), cat, OPT);
    const frames = r.cutPlans.filter((c) => c.materialName === 'SYN frame');
    expect(frames).toHaveLength(2);
    expect(new Set(frames.map((f) => f.materialId)).size).toBe(2);
  });

  it('T25: negative dimensions / zero qty are blocked', () => {
    const { cat, systemId } = syntheticCatalog();
    const r = runEstimate(project({ lines: [line({ systemId, widthMm: -5, qty: 0 })] }), cat, OPT);
    expect(r.gate).toBe('BLOCKED');
    expect(r.diagnostics.map((d) => d.code)).toEqual(expect.arrayContaining(['invalid_width', 'invalid_qty']));
  });

  it('T31: mixed geometry without recipe gives explanatory blocking diagnostic', () => {
    const { cat, systemId } = syntheticCatalog();
    const r = runEstimate(project({ lines: [line({ systemId, family: 'mixed' })] }), cat, OPT);
    expect(r.diagnostics.map((d) => d.code)).toContain('unsupported_geometry');
    expect(r.gate).toBe('BLOCKED');
  });

  it('missing recipe parameter keeps estimate incomplete (no silent default)', () => {
    const { cat, systemId, glassId, recipe } = syntheticCatalog();
    recipe.params.find((p) => p.name === 'glass_w_deduction_mm')!.value = null;
    const r = runEstimate(project({ lines: [line({ systemId, glazing: { type: 'double', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId, glassId], gapsMm: [12], readyMadeMaterialId: null } })] }), cat, OPT);
    expect(r.gate).toBe('INCOMPLETE');
    expect(r.diagnostics.map((d) => d.code)).toContain('missing_recipe_parameter');
  });

  it('T21 in engine: no-discount items are excluded from supplier discount', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    const r = runEstimate(project({ settings: settings({ supplierDiscountPct: '10' }), lines: [line({ systemId, glazing: { type: 'double', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId, glassId], gapsMm: [12], readyMadeMaterialId: null } })] }), cat, OPT);
    const sil = r.lines.find((l) => l.role === 'silicone')!;
    expect(sil.discount).toBe('0.00');
    const frame = r.lines.find((l) => l.role === 'frame_sliding_3track')!;
    expect(D(frame.discount!).eq(D(frame.grossCost!).times(0.1).toDecimalPlaces(2))).toBe(true);
  });
});

describe('robustness of incomplete input', () => {
  it('an empty quick-area project is BLOCKED with a diagnostic, never an exception', async () => {
    const { WinxDb } = await import('../src/data/db');
    const { MemoryAdapter } = await import('../src/data/storage');
    const { seedDatabase } = await import('../src/data/seed');
    const { newProject, estimateProject, newLine } = await import('../src/services/estimates');
    const db = await WinxDb.open(new MemoryAdapter());
    seedDatabase(db);
    const p = newProject(db, { name: 'x', mode: 'QUICK_AREA', quick: { requestedAreaM2: '', averageWidthMm: 1500, averageHeightMm: 2000, rounding: 'CEILING' } });
    const r = estimateProject(db, p);
    expect(r.gate).toBe('BLOCKED');
    expect(r.diagnostics.some((d) => d.code === 'invalid_requested_area')).toBe(true);
    expect(r.requestedAreaM2).toBeNull();
    const two = { ...p, lines: [newLine(p, { sharePct: '' } as never), newLine(p, { sharePct: '50' } as never)] };
    expect(estimateProject(db, two).gate).toBe('BLOCKED');
  });
});
