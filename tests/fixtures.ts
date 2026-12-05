// Synthetic TEST ONLY fixtures. Not real manufacturer data; never used in real quotes.
import type { CatalogSnapshot } from '../src/domain/catalog';
import { instantiateTemplate, templateForFamily } from '../src/domain/recipeTemplates';
import type { CostSettings, Material, OpeningLine, PriceRecord, Project, Recipe } from '../src/domain/types';

const NOW = '2026-12-01T00:00:00.000Z';
let seq = 0;
const id = (p: string) => `${p}-${++seq}`;

export function mat(partial: Partial<Material> & { nameAr: string; role: string | null; category: Material['category'] }): Material {
  return {
    id: id('m'),
    sku: id('sku'),
    code: null,
    codeRaw: null,
    brandId: null,
    systemId: null,
    supplierId: null,
    nameEn: '',
    colorGroup: null,
    saleUnit: 'piece',
    packSize: null,
    stockLengthMm: null,
    stockLengthStatus: 'unknown',
    kgPerM: null,
    thicknessMm: null,
    rollWidthMm: null,
    rollLengthMm: null,
    discountEligible: null,
    status: 'DRAFT',
    archived: false,
    attrs: {},
    source: null,
    notes: 'TEST ONLY',
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    ...partial,
  };
}

export function price(m: Material, price: string, unit: PriceRecord['unit'], extra: Partial<PriceRecord> = {}): PriceRecord {
  return { id: id('p'), materialId: m.id, priceListId: null, unit, price, referencePricePerM: null, currency: 'EGP', taxIncluded: false, effectiveDate: '2026-11-01', status: 'APPROVED', source: 'OWNER_INPUT', sourceRef: null, note: 'TEST ONLY', supersedesId: null, createdAt: NOW, ...extra };
}

export function settings(over: Partial<CostSettings> = {}): CostSettings {
  return {
    currency: 'EGP',
    glassWastePct: '5',
    meshWastePct: '0',
    profileExtraDamagePct: '0',
    kerfMm: 3,
    endTrimMm: 0,
    minReusableRemnantMm: 500,
    laborFabricationPerM2: '0',
    laborInstallationPerM2: '0',
    laborPerOpening: '0',
    iguAssemblyLaborPerM2: '0',
    transportFixed: '0',
    overheadPct: '0',
    contingencyPct: '0',
    pricingMode: 'MARKUP',
    pricingRatePct: '0',
    supplierDiscountPct: '0',
    taxPct: null,
    otherCosts: [],
    ...over,
  };
}

export function line(over: Partial<OpeningLine> = {}): OpeningLine {
  return {
    id: id('l'),
    code: 'W1',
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
    glazing: { type: 'double', mode: 'RAW_ASSEMBLY', paneMaterialIds: [null, null], gapsMm: [12], readyMadeMaterialId: null },
    screen: { type: 'sliding', count: 1, meshMaterialId: null },
    geometry: null,
    notes: '',
    ...over,
  };
}

export function project(over: Partial<Project> = {}): Project {
  return { id: id('prj'), number: 'T-1', name: 'TEST ONLY', customerName: '', customerPhone: '', site: '', status: 'DRAFT', mode: 'DETAILED', quick: null, lines: [], settings: settings(), paramOverrides: {}, notes: '', isTestOnly: true, createdAt: NOW, updatedAt: NOW, ...over };
}

/** Fill every recipe parameter with its suggested value as an explicit ESTIMATE_ASSUMPTION override. */
export function suggestedOverrides(r: Recipe, tweak: Record<string, number> = {}) {
  const o: Project['paramOverrides'][string] = {};
  for (const p of r.params) {
    const v = tweak[p.name] ?? p.suggested;
    if (v != null) o[p.name] = { value: v, source: 'ESTIMATE_ASSUMPTION', note: 'TEST ONLY' };
  }
  return o;
}

/** A complete synthetic sliding system "SYN-A" (TEST ONLY). */
export function syntheticCatalog(opts: { brandKey?: string; deductions?: Record<string, number> } = {}) {
  const brandId = id('brand');
  const systemId = id('sys');
  const recipe = instantiateTemplate(templateForFamily('sliding')!, { id: id('r'), systemId, key: 'syn.sliding', status: 'VERIFIED', now: NOW });
  for (const p of recipe.params) {
    p.value = opts.deductions?.[p.name] ?? p.suggested;
    p.source = 'MANUFACTURER_TECHNICAL_DOCUMENT';
    p.evidence = 'TEST ONLY synthetic';
  }
  const prof = (role: string, nameAr: string, bar: string) => {
    const m = mat({ nameAr, role, category: 'profile', systemId, brandId, colorGroup: 'white_beige', saleUnit: 'bar', stockLengthMm: 6000, stockLengthStatus: 'confirmed' });
    return [m, price(m, bar, 'bar')] as const;
  };
  const rows: (readonly [Material, PriceRecord])[] = [
    prof('frame_sliding_3track', 'SYN frame', '900'),
    prof('sash_sliding_large', 'SYN sash', '800'),
    prof('bead_sliding_double', 'SYN bead', '150'),
    prof('interlock_sliding', 'SYN interlock', '250'),
    prof('screen_sash_large', 'SYN screen sash', '400'),
    prof('aluminum_rail', 'SYN rail', '200'),
  ];
  const steel = mat({ nameAr: 'SYN steel', role: 'steel_frame', category: 'reinforcement', saleUnit: 'bar', stockLengthMm: 6000, stockLengthStatus: 'confirmed', kgPerM: '1.2' });
  const steelS = mat({ nameAr: 'SYN steel sash', role: 'steel_sash', category: 'reinforcement', saleUnit: 'bar', stockLengthMm: 6000, stockLengthStatus: 'confirmed', kgPerM: '1.0' });
  rows.push([steel, price(steel, '60', 'kg')], [steelS, price(steelS, '60', 'kg')]);
  const glass = mat({ nameAr: 'SYN clear 6mm', role: 'glass_pane', category: 'glass', saleUnit: 'm2', thicknessMm: 6 });
  rows.push([glass, price(glass, '650', 'm2')]);
  const iguRoles: [string, string, PriceRecord['unit']][] = [
    ['igu_spacer', '10', 'm'],
    ['igu_sealant_primary', '2', 'm'],
    ['igu_sealant_secondary', '3', 'm'],
    ['igu_desiccant', '1', 'm'],
    ['igu_corner_key', '1', 'piece'],
  ];
  for (const [r, pr, u] of iguRoles) {
    const m = mat({ nameAr: `SYN ${r}`, role: r, category: 'igu_component', saleUnit: u });
    rows.push([m, price(m, pr, u)]);
  }
  const mesh = mat({ nameAr: 'SYN mesh roll 150x20', role: 'mesh_fiber', category: 'mesh', saleUnit: 'roll', rollWidthMm: 1500, rollLengthMm: 20000 });
  rows.push([mesh, price(mesh, '800', 'roll')]);
  const hw: [string, string, PriceRecord['unit'], number | null][] = [
    ['sliding_lock', '145', 'piece', null],
    ['sliding_handle', '60', 'piece', null],
    ['roller_set_single', '56.7', 'set', null],
    ['sliding_strike', '3.82', 'piece', null],
    ['screen_wheel', '5.25', 'piece', null],
    ['screen_corner_assembly', '4.2', 'piece', null],
    ['screen_spline', '2.81', 'm', null],
    ['fixing_screw', '1.9', 'piece', null],
    ['screw_cap', '157.5', 'pack', 1000],
    ['silicone', '43', 'piece', null],
    ['foam', '178.5', 'piece', null],
    ['glazing_packer', '339.14', 'pack', 1000],
    ['drain_cap', '504', 'pack', 1000],
  ];
  for (const [r, pr, u, pack] of hw) {
    const m = mat({ nameAr: `SYN ${r}`, role: r, category: 'hardware', saleUnit: u, packSize: pack, discountEligible: r === 'silicone' || r === 'foam' ? false : null });
    rows.push([m, price(m, pr, u)]);
  }
  const cat: CatalogSnapshot = {
    brands: [{ id: brandId, nameAr: 'SYN', nameEn: opts.brandKey ?? 'SYN', aliases: [], status: 'ACTIVE', notes: 'TEST ONLY', createdAt: NOW, updatedAt: NOW }],
    suppliers: [],
    systems: [{ id: systemId, brandId, nameAr: 'SYN sliding', nameEn: 'SYN sliding', family: 'sliding', series: '', frameDepthMm: null, chambers: null, status: 'VERIFIED', notes: '', createdAt: NOW, updatedAt: NOW }],
    colors: [{ id: 'white_beige', nameAr: 'أبيض / بيج', nameEn: 'White/Beige', aliases: [] }],
    materials: rows.map((r) => r[0]),
    prices: rows.map((r) => r[1]),
    recipes: [recipe],
    roleMappings: [],
  };
  return { cat, systemId, brandId, recipe, glassId: glass.id, meshId: mesh.id };
}
