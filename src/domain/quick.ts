// Quick estimate by total area: theoretical count = area / average opening area,
// modeled count with explicit rounding policy. Requested area is never silently
// replaced by the modeled area.
import { D, Decimal, decOrNull, qty } from './money';
import type { CountRounding, QuickAreaInput } from './types';

export interface QuickLineShare {
  widthMm: number;
  heightMm: number;
  sharePct: string | null;
}

export interface QuickCountsResult {
  error: string | null;
  theoreticalCount: string;
  modeledCount: number;
  modeledAreaM2: string;
  requestedAreaM2: string;
  varianceM2: string;
  perLine: { theoreticalCount: string; modeledCount: number; avgAreaM2: string }[];
}

function roundCount(x: Decimal, r: CountRounding): number {
  if (r === 'CEILING') return x.ceil().toNumber();
  if (r === 'FLOOR') return x.floor().toNumber();
  return x.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

export function quickCounts(q: QuickAreaInput, lines: QuickLineShare[]): QuickCountsResult {
  // An empty/invalid area is reported by validateProject (blocking); count it as zero here.
  const area = decOrNull(q.requestedAreaM2) ?? D(0);
  const shares = lines.length <= 1 ? [D(100)] : lines.map((l) => decOrNull(l.sharePct) ?? D(0));
  const shareSum = shares.reduce((a, b) => a.plus(b), D(0));
  let error: string | null = null;
  if (!shareSum.eq(100)) error = 'mix_must_sum_100';
  let theo = D(0);
  let modeled = 0;
  let modeledArea = D(0);
  const perLine = (lines.length ? lines : [{ widthMm: q.averageWidthMm, heightMm: q.averageHeightMm, sharePct: '100' }]).map((l, i) => {
    const avg = D(l.widthMm || q.averageWidthMm).times(l.heightMm || q.averageHeightMm).div(1e6);
    const t = avg.gt(0) ? area.times(shares[i] ?? 0).div(100).div(avg) : D(0);
    const m = roundCount(qty(t, 9), q.rounding);
    theo = theo.plus(t);
    modeled += m;
    modeledArea = modeledArea.plus(avg.times(m));
    return { theoreticalCount: qty(t, 4).toFixed(), modeledCount: m, avgAreaM2: qty(avg).toFixed() };
  });
  return {
    error,
    theoreticalCount: qty(theo, 4).toFixed(),
    modeledCount: modeled,
    modeledAreaM2: qty(modeledArea).toFixed(),
    requestedAreaM2: area.toFixed(),
    varianceM2: qty(modeledArea.minus(area)).toFixed(),
    perLine,
  };
}
