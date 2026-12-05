// Arabic/English text normalization used by importers, search and matching.
// Original evidence is always preserved separately; these helpers only produce
// normalized *candidates*.

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';

/** Bidi control characters that PDF text layers embed (RLE, PDF, LRE, RLM, ...). */
const BIDI_CONTROLS = /[‎‏‪-‮⁦-⁩؜﻿]/g;

export function toWesternDigits(s: string): string {
  let out = '';
  for (const ch of s) {
    const a = ARABIC_INDIC.indexOf(ch);
    const p = PERSIAN.indexOf(ch);
    out += a >= 0 ? String(a) : p >= 0 ? String(p) : ch;
  }
  return out;
}

/**
 * Clean extracted text: NFKC (expands Arabic presentation forms), strip bidi marks,
 * tatweel, normalize digits and whitespace. Fixes the unambiguous lam-alef-hamza
 * ligature extraction artifact (e.g. "األسعار" -> "الأسعار") common in Arabic PDFs.
 */
export function cleanText(s: string): string {
  let t = (s ?? '').normalize('NFKC').replace(BIDI_CONTROLS, '');
  t = t.replace(/ـ/g, ''); // tatweel ـ
  t = toWesternDigits(t);
  // "األ" never occurs in valid Arabic: it is the swapped lam-alef-hamza ligature.
  t = t.replace(/ا([أإآ])ل/g, 'ال$1').replace(/(^|\s)ل([أإآ])ل/g, '$1لل$2');
  t = t.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  return t;
}

/** Aggressive form for matching only (never for display). */
export function matchKey(s: string): string {
  return cleanText(s)
    .toLowerCase()
    .replace(/[ً-ْٰ]/g, '') // harakat
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[\s\-_/\\.,:;()[\]{}'"`+×*]+/g, '');
}

export function containsAny(haystack: string, needles: string[]): boolean {
  const h = matchKey(haystack);
  return needles.some((n) => h.includes(matchKey(n)));
}

/** Normalize a supplier/manufacturer product code candidate: "Kl -S733" -> "KL-S733". */
export function normalizeCode(raw: string): string {
  let c = cleanText(raw).toUpperCase();
  c = c.replace(/\s*-\s*/g, '-').replace(/\s+/g, '');
  return c;
}

/** Looks like a product code (latin letters + digits, optional dash). */
export function isCodeLike(s: string): boolean {
  const c = cleanText(s);
  return /^[A-Za-z]{1,5}\s*-?\s*[A-Za-z]{0,3}\s*\d{2,6}[A-Za-z]?$/.test(c) || /^\d{1,3}[A-Za-z]{1,5}-?[A-Za-z]{0,3}\d{0,4}$/.test(c);
}

const ARABIC_RE = /[؀-ۿ]/;
export const hasArabic = (s: string) => ARABIC_RE.test(s);

export function slug(s: string): string {
  return matchKey(s).slice(0, 40) || 'x';
}
