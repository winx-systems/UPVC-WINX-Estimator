// Pure pricing rules (documented order: line gross -> eligible discount -> markup/margin -> tax).
import { D, Decimal, money } from './money';

export interface DiscountLine {
  gross: string;
  discountEligible: boolean | null; // null = unknown, treated as eligible but flagged elsewhere
}

/** Supplier discount applies only to eligible lines; no-discount items are honoured. */
export function applySupplierDiscount(lines: DiscountLine[], pct: string): { net: Decimal; discount: Decimal } {
  let net = D(0);
  let discount = D(0);
  for (const l of lines) {
    const g = money(D(l.gross));
    const d = l.discountEligible === false ? D(0) : money(g.times(pct).div(100));
    net = net.plus(g.minus(d));
    discount = discount.plus(d);
  }
  return { net, discount };
}

export function sellingPrice(cost: string, mode: 'MARKUP' | 'MARGIN', ratePct: string): Decimal {
  const r = D(ratePct).div(100);
  if (mode === 'MARGIN') {
    if (r.gte(1)) throw new Error('margin_out_of_range');
    return money(D(cost).div(D(1).minus(r)));
  }
  return money(D(cost).times(D(1).plus(r)));
}

/** Purchase in whole packs (e.g. per-1000 packs). */
export function packPurchase(required: number, packSize: number, packPrice: string): { packs: number; cost: Decimal } {
  const packs = Math.ceil(required / packSize);
  return { packs, cost: money(D(packPrice).times(packs)) };
}

/** Raw pane glass: net area per layer × layers × (1 + waste) × price. */
export function rawGlassCost(netAreaPerLayerM2: string, layers: number, wastePct: string, pricePerM2: string): { areaM2: Decimal; cost: Decimal } {
  const areaM2 = D(netAreaPerLayerM2).times(layers).times(D(1).plus(D(wastePct).div(100)));
  return { areaM2, cost: money(areaM2.times(pricePerM2)) };
}

/** Ready-made IGU: priced once per unit area; never multiplied by pane count. */
export function readyMadeGlassCost(netAreaM2: string, wastePct: string, pricePerM2: string): Decimal {
  return money(D(netAreaM2).times(D(1).plus(D(wastePct).div(100))).times(pricePerM2));
}
