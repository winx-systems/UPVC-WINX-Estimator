// Catalog snapshot used by the engine plus deterministic resolvers
// (role -> material, material -> effective approved price).
import type { Brand, ColorGroup, Material, PriceRecord, ProfileSystem, Recipe, Supplier } from './types';

export interface RoleMapping {
  id: string;
  systemId: string;
  role: string;
  colorGroup: string | null;
  materialId: string;
}

export interface CatalogSnapshot {
  brands: Brand[];
  suppliers: Supplier[];
  systems: ProfileSystem[];
  colors: ColorGroup[];
  materials: Material[];
  prices: PriceRecord[];
  recipes: Recipe[];
  roleMappings: RoleMapping[];
}

export type Resolution =
  | { kind: 'ok'; material: Material; via: 'mapping' | 'system' | 'brand' | 'generic' }
  | { kind: 'missing' }
  | { kind: 'ambiguous'; candidates: Material[] };

export function materialColors(m: Material): string[] {
  const extra = Array.isArray(m.attrs?.colorGroups) ? (m.attrs.colorGroups as string[]) : [];
  return m.colorGroup ? [m.colorGroup, ...extra] : extra;
}

/** Resolve a recipe role for a system/colour to exactly one material, or report missing/ambiguous. */
export function resolveRole(cat: CatalogSnapshot, role: string, systemId: string | null, color: string | null): Resolution {
  const sys = systemId ? cat.systems.find((s) => s.id === systemId) : undefined;
  if (systemId) {
    const maps = cat.roleMappings.filter((m) => m.systemId === systemId && m.role === role);
    const exact = maps.find((m) => m.colorGroup === color) ?? maps.find((m) => m.colorGroup == null);
    if (exact) {
      const mat = cat.materials.find((m) => m.id === exact.materialId && !m.archived);
      if (mat) return { kind: 'ok', material: mat, via: 'mapping' };
    }
  }
  const active = cat.materials.filter((m) => !m.archived && m.role === role);
  const colorScore = (m: Material) => {
    const cs = materialColors(m);
    if (color && cs.includes(color)) return 2;
    if (cs.length === 0) return 1;
    return 0; // explicit other colour -> not usable
  };
  const tiers: { via: 'system' | 'brand' | 'generic'; list: Material[] }[] = [
    { via: 'system', list: systemId ? active.filter((m) => m.systemId === systemId) : [] },
    { via: 'brand', list: sys ? active.filter((m) => m.systemId == null && m.brandId === sys.brandId) : [] },
    { via: 'generic', list: active.filter((m) => m.systemId == null && m.brandId == null) },
  ];
  for (const t of tiers) {
    const usable = t.list.filter((m) => colorScore(m) > 0);
    if (!usable.length) continue;
    const best = Math.max(...usable.map(colorScore));
    const top = usable.filter((m) => colorScore(m) === best);
    if (top.length === 1) return { kind: 'ok', material: top[0], via: t.via };
    return { kind: 'ambiguous', candidates: top };
  }
  return { kind: 'missing' };
}

/** Latest APPROVED price effective on or before `asOf` (YYYY-MM-DD). */
export function effectivePrice(prices: PriceRecord[], materialId: string, asOf: string): PriceRecord | null {
  let best: PriceRecord | null = null;
  for (const p of prices) {
    if (p.materialId !== materialId || p.status !== 'APPROVED' || p.effectiveDate > asOf) continue;
    if (!best || p.effectiveDate > best.effectiveDate || (p.effectiveDate === best.effectiveDate && p.createdAt > best.createdAt)) best = p;
  }
  return best;
}

export function hasPendingPrice(prices: PriceRecord[], materialId: string): boolean {
  return prices.some((p) => p.materialId === materialId && p.status === 'PENDING_REVIEW');
}

export function pickRecipe(cat: CatalogSnapshot, systemId: string | null, family: string, recipeId: string | null): Recipe | null {
  if (recipeId) return cat.recipes.find((r) => r.id === recipeId) ?? null;
  const rank = { VERIFIED: 3, ESTIMATE_ONLY: 2, DRAFT: 1, RETIRED: 0 } as const;
  const list = cat.recipes.filter((r) => r.systemId === systemId && r.family === family && r.status !== 'RETIRED');
  list.sort((a, b) => rank[b.status] - rank[a.status] || b.version - a.version);
  return list[0] ?? null;
}
