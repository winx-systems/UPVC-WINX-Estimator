// Deterministic 1D stock cutting (best-fit decreasing with stable tie-breakers).
// All lengths are handled internally in integer tenths of a millimetre so the
// conservation invariant (cuts + kerf + trim + leftover = stock) holds exactly.
import type { CutAngle, CutBar, CutPlan } from './types';

export interface PieceRequest {
  id: string;
  lengthMm: number;
  label: string;
  angle: CutAngle | null;
}

export interface RemnantStock {
  id: string;
  lengthMm: number;
}

export interface CutOptions {
  stockLengthMm: number;
  kerfMm: number; // one kerf per extracted piece (conservative convention, configurable after machine validation)
  trimMm: number; // end trim per bar
  minReusableRemnantMm: number;
  remnants?: RemnantStock[];
  preferRemnants?: boolean;
}

const T = (mm: number) => Math.round(mm * 10);
const MM = (t: number) => t / 10;

interface OpenBar {
  source: 'new' | 'remnant';
  remnantId?: string;
  stock: number;
  free: number; // remaining capacity (tenths)
  cuts: PieceRequest[];
  order: number;
}

export function optimizeCuts(pieces: PieceRequest[], opt: CutOptions, meta: { materialId: string; materialName: string; code: string | null; colorGroup: string | null }): CutPlan {
  const kerf = T(opt.kerfMm);
  const trim = T(opt.trimMm);
  const stock = T(opt.stockLengthMm);
  // Stable deterministic order: length desc, then id asc (order-invariant output).
  const sorted = [...pieces].sort((a, b) => T(b.lengthMm) - T(a.lengthMm) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const bars: OpenBar[] = [];
  const infeasible: PieceRequest[] = [];
  let order = 0;
  const remnants = [...(opt.remnants ?? [])].sort((a, b) => T(a.lengthMm) - T(b.lengthMm) || (a.id < b.id ? -1 : 1));
  const usedRemnants = new Set<string>();

  for (const p of sorted) {
    const need = T(p.lengthMm) + kerf;
    if (T(p.lengthMm) <= 0) {
      infeasible.push(p);
      continue;
    }
    // best fit among open bars (smallest free that fits), tie -> earliest bar
    let best: OpenBar | null = null;
    for (const b of bars) if (b.free >= need && (!best || b.free < best.free || (b.free === best.free && b.order < best.order))) best = b;
    if (!best && opt.preferRemnants !== false) {
      const r = remnants.find((x) => !usedRemnants.has(x.id) && T(x.lengthMm) - trim >= need);
      if (r) {
        usedRemnants.add(r.id);
        best = { source: 'remnant', remnantId: r.id, stock: T(r.lengthMm), free: T(r.lengthMm) - trim, cuts: [], order: order++ };
        bars.push(best);
      }
    }
    if (!best) {
      if (stock - trim < need) {
        infeasible.push(p);
        continue;
      }
      best = { source: 'new', stock, free: stock - trim, cuts: [], order: order++ };
      bars.push(best);
    }
    best.cuts.push(p);
    best.free -= need;
  }

  const outBars: CutBar[] = bars.map((b, i) => {
    const used = b.cuts.reduce((s, c) => s + T(c.lengthMm), 0);
    const kerfTotal = kerf * b.cuts.length;
    const leftover = b.stock - used - kerfTotal - trim;
    if (leftover < 0) throw new Error('cutting invariant violated: negative leftover');
    return {
      index: i + 1,
      source: b.source,
      remnantId: b.remnantId,
      stockLengthMm: MM(b.stock),
      cuts: b.cuts.map((c) => ({ pieceId: c.id, lengthMm: MM(T(c.lengthMm)), label: c.label, angle: c.angle })),
      usedMm: MM(used),
      kerfMm: MM(kerfTotal),
      trimMm: MM(trim),
      leftoverMm: MM(leftover),
      reusable: leftover >= T(opt.minReusableRemnantMm),
    };
  });
  const totalRequired = pieces.reduce((s, p) => s + T(p.lengthMm), 0);
  return {
    ...meta,
    stockLengthMm: opt.stockLengthMm,
    kerfMm: opt.kerfMm,
    trimMm: opt.trimMm,
    algorithm: 'FFD',
    optimality: infeasible.length ? 'INFEASIBLE' : 'FEASIBLE',
    bars: outBars,
    newBars: outBars.filter((b) => b.source === 'new').length,
    infeasible: infeasible.map((p) => ({ pieceId: p.id, lengthMm: p.lengthMm, label: p.label })),
    totalRequiredMm: MM(totalRequired),
    totalWasteMm: MM(outBars.reduce((s, b) => s + T(b.kerfMm) + T(b.trimMm) + (b.reusable ? 0 : T(b.leftoverMm)), 0)),
    reusableRemnantMm: MM(outBars.reduce((s, b) => s + (b.reusable ? T(b.leftoverMm) : 0), 0)),
  };
}

/** Verify conservation for every bar: cuts + kerf + trim + leftover = stock. */
export function checkConservation(plan: CutPlan): boolean {
  return plan.bars.every((b) => T(b.usedMm) + T(b.kerfMm) + T(b.trimMm) + T(b.leftoverMm) === T(b.stockLengthMm) && T(b.usedMm) === b.cuts.reduce((s, c) => s + T(c.lengthMm), 0));
}

// ------------------------------------------------------------ mesh roll packing

export interface RectPiece {
  id: string;
  widthMm: number;
  heightMm: number;
  label: string;
}

export interface RollPackResult {
  feasible: boolean;
  infeasible: RectPiece[];
  rolls: number;
  usedLengthMm: number;
  shelves: { rollIndex: number; heightMm: number; pieces: { id: string; across: number; along: number }[] }[];
  usedAreaM2: number;
  purchasedAreaM2: number;
}

/**
 * Deterministic shelf packing of rectangular mesh cuts on rolls of fixed usable width.
 * A piece must fit across the roll width (rotation optional). Shelves are never split
 * across rolls. This never solves an infeasible cut by area division.
 */
export function packRoll(pieces: RectPiece[], rollWidthMm: number, rollLengthMm: number, allowRotation: boolean): RollPackResult {
  const infeasible: RectPiece[] = [];
  const oriented: { id: string; across: number; along: number }[] = [];
  for (const p of pieces) {
    const opts: [number, number][] = [[p.widthMm, p.heightMm]];
    if (allowRotation) opts.push([p.heightMm, p.widthMm]);
    // choose orientation that fits across and minimizes length along roll
    const fits = opts.filter(([a, b]) => a <= rollWidthMm && b <= rollLengthMm).sort((x, y) => x[1] - y[1] || y[0] - x[0]);
    if (!fits.length) {
      infeasible.push(p);
      continue;
    }
    oriented.push({ id: p.id, across: fits[0][0], along: fits[0][1] });
  }
  oriented.sort((a, b) => b.along - a.along || b.across - a.across || (a.id < b.id ? -1 : 1));
  const shelves: { heightMm: number; free: number; pieces: typeof oriented }[] = [];
  for (const o of oriented) {
    const s = shelves.find((sh) => sh.free >= o.across && sh.heightMm >= o.along);
    if (s) {
      s.pieces.push(o);
      s.free -= o.across;
    } else shelves.push({ heightMm: o.along, free: rollWidthMm - o.across, pieces: [o] });
  }
  // pack shelves into rolls (first fit decreasing by height)
  const rolls: number[] = [];
  const placed: RollPackResult['shelves'] = [];
  for (const s of shelves) {
    let idx = rolls.findIndex((used) => used + s.heightMm <= rollLengthMm);
    if (idx < 0) {
      rolls.push(0);
      idx = rolls.length - 1;
    }
    rolls[idx] += s.heightMm;
    placed.push({ rollIndex: idx + 1, heightMm: s.heightMm, pieces: s.pieces });
  }
  const usedArea = oriented.reduce((s, o) => s + o.across * o.along, 0) / 1e6;
  return {
    feasible: infeasible.length === 0,
    infeasible,
    rolls: rolls.length,
    usedLengthMm: rolls.reduce((a, b) => a + b, 0),
    shelves: placed,
    usedAreaM2: usedArea,
    purchasedAreaM2: (rolls.length * rollWidthMm * rollLengthMm) / 1e6,
  };
}
