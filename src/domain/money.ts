// Deterministic decimal arithmetic. Money and quantities are never JS floats in
// the costing path; they are Decimal and serialized as canonical strings.
import Decimal from 'decimal.js';
import { toWesternDigits } from './text';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };
export type DecStr = string;

export const D = (v: Decimal.Value): Decimal => new Decimal(v);
export const ZERO = new Decimal(0);

/** Round money per line policy: 2 decimals, half-up. */
export const money = (d: Decimal): Decimal => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
export const qty = (d: Decimal, dp = 3): Decimal => d.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
export const str = (d: Decimal | null | undefined): DecStr | null => (d == null ? null : d.toFixed());
export const moneyStr = (d: Decimal | null | undefined): DecStr | null => (d == null ? null : money(d).toFixed(2));

export function sum(values: Decimal[]): Decimal {
  return values.reduce((a, b) => a.plus(b), ZERO);
}

export interface ParsedNumber {
  value: Decimal | null;
  ambiguous: boolean;
  reason?: string;
}

/**
 * Parse a number as printed in a supplier document. Accepts Arabic-Indic digits,
 * Arabic decimal separator (٫), thousands separators (, ٬) when unambiguous.
 * Returns ambiguous=true (value null) when the format cannot be interpreted safely,
 * e.g. "1,234" where comma could be a decimal mark in some locales is accepted only
 * if followed by exactly 3 digits and the string contains a dot later or nothing else.
 */
export function parseSupplierNumber(raw: string | number | null | undefined): ParsedNumber {
  if (raw == null) return { value: null, ambiguous: false };
  if (typeof raw === 'number') return Number.isFinite(raw) ? { value: new Decimal(raw), ambiguous: false } : { value: null, ambiguous: true, reason: 'not_finite' };
  let s = toWesternDigits(String(raw)).replace(/[‎‏‪-‮\s]/g, '').replace(/٫/g, '.').replace(/٬/g, ',');
  s = s.replace(/(EGP|ج\.?م|جنيه|ج)$/i, '');
  if (s === '' || s === '-' || s === '—') return { value: null, ambiguous: false };
  if (/^-?\d+(\.\d+)?$/.test(s)) return { value: new Decimal(s), ambiguous: false };
  // thousands with comma and optional dot decimals: 1,052.09 / 11,442.42 / 141,700
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return { value: new Decimal(s.replace(/,/g, '')), ambiguous: false };
  // single comma with 1-2 decimals e.g. "12,5" — ambiguous decimal mark
  if (/^-?\d+,\d{1,2}$/.test(s)) return { value: null, ambiguous: true, reason: 'comma_decimal_ambiguous' };
  return { value: null, ambiguous: true, reason: 'unparseable' };
}

export function decOrNull(v: DecStr | number | null | undefined): Decimal | null {
  if (v == null || v === '') return null;
  try {
    const d = new Decimal(v);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

export function fmtMoney(v: DecStr | Decimal | null | undefined, locale: 'ar' | 'en' = 'ar'): string {
  if (v == null) return '—';
  const n = Number(typeof v === 'string' ? v : v.toFixed(2));
  return n.toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtNum(v: DecStr | Decimal | number | null | undefined, dp = 2, locale: 'ar' | 'en' = 'ar'): string {
  if (v == null) return '—';
  const n = typeof v === 'number' ? v : Number(typeof v === 'string' ? v : v.toFixed());
  return n.toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { maximumFractionDigits: dp });
}
