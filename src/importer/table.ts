// Generic, position-aware price-table reconstruction from text items.
// Works on PDF text layers and OCR word boxes. It never invents values: every
// produced cell keeps its raw text, page and row band.
import { cleanText, hasArabic, matchKey } from '../domain/text';
import type { TextItem } from './items';

export type ColType = 'serial' | 'code' | 'name' | 'price_m' | 'price_bar' | 'price_kg' | 'price' | 'notes' | 'image' | 'color';

export interface Column {
  type: ColType;
  x: number; // centre
  label: string;
  colorIds?: string[];
  stockLengthM?: number | null; // stated in header, e.g. "سعر العود (6 متر)"
}

export interface ColorDef {
  id: string;
  aliases: string[];
}

export const DEFAULT_COLORS: ColorDef[] = [
  { id: 'white_beige', aliases: ['أبيض', 'ابيض', 'بيج', 'white', 'beige'] },
  { id: 'wood', aliases: ['خشبي', 'خشابي', 'جولدن أوك', 'جولدن اوك', 'wood', 'golden oak', 'بني'] },
  { id: 'gray_black', aliases: ['جراي', 'رمادي', 'رمـــادي', 'أسود', 'اسود', 'gray', 'grey', 'black', 'anthracite'] },
  { id: 'aru', aliases: ['أرو', 'ارو', 'aru'] },
];

export function detectColors(text: string, colors: ColorDef[] = DEFAULT_COLORS): string[] {
  const k = ' ' + cleanText(text).toLowerCase() + ' ';
  const out: string[] = [];
  for (const c of colors) {
    if (c.aliases.some((a) => {
      const al = cleanText(a).toLowerCase();
      // whole-word-ish match (Arabic words may carry "ال" prefix)
      return new RegExp(`(^|[\\s(/\\-ـ،,])(ال)?${al.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([\\s)/\\-ـ،,]|$)`).test(k);
    }))
      out.push(c.id);
  }
  return out;
}

export interface SectionContext {
  title: string;
  systemFamily: 'sliding' | 'casement' | 'complementary' | null;
  colorIds: string[];
  discountEligible: boolean | null;
  categoryHint: string | null;
}

export interface RawRow {
  page: number;
  ordinal: number; // order within page
  y: number;
  serial: number | null;
  code: string | null;
  name: string;
  nameParts: string[];
  prices: { col: Column | null; raw: string }[];
  notes: string;
  context: SectionContext;
  columns: Column[];
  method: TextItem['source'];
  minConfidence: number | null;
  extraNumbers: string[];
}

export interface TableParseResult {
  rows: RawRow[];
  titles: { page: number; text: string }[];
  headerPages: number[];
  pagesWithoutRows: number[];
  allText: string;
}

const NUM_RE = /^-?[\d٠-٩][\d٠-٩,.٫٬]*$/;
const MULTI_NUM_RE = /^[\d.,]+(\/[\d.,]+)+$/;
const isNumericToken = (s: string) => {
  const t = cleanText(s);
  return NUM_RE.test(t) || MULTI_NUM_RE.test(t) || t === '-' || t === '—';
};

interface Line {
  page: number;
  y: number;
  items: TextItem[];
}

export function clusterLines(items: TextItem[], tol = 2.6): Line[] {
  const byPage = new Map<number, TextItem[]>();
  for (const it of items) (byPage.get(it.page) ?? byPage.set(it.page, []).get(it.page)!).push(it);
  const lines: Line[] = [];
  for (const [page, its] of [...byPage.entries()].sort((a, b) => a[0] - b[0])) {
    const sorted = [...its].sort((a, b) => b.y - a.y);
    for (const it of sorted) {
      const last = lines[lines.length - 1];
      if (last && last.page === page && Math.abs(last.y - it.y) <= tol) {
        last.items.push(it);
        last.y = (last.y * (last.items.length - 1) + it.y) / last.items.length;
      } else lines.push({ page, y: it.y, items: [it] });
    }
  }
  for (const l of lines) {
    // glue numeric fragments that touch ("96,5" + "70" -> "96,570"): split by the PDF producer
    const asc = [...l.items].sort((a, b) => a.x - b.x);
    const out: TextItem[] = [];
    for (const it of asc) {
      const prev = out[out.length - 1];
      if (prev && /^[\d.,]+$/.test(prev.str.trim()) && /^[\d.,]+$/.test(it.str.trim()) && it.x - (prev.x + prev.w) <= 1.2 && it.x - (prev.x + prev.w) >= -1.5)
        out[out.length - 1] = { ...prev, str: prev.str.trim() + it.str.trim(), w: it.x + it.w - prev.x };
      else out.push(it);
    }
    l.items = out.sort((a, b) => b.x + b.w / 2 - (a.x + a.w / 2));
  }
  return lines;
}

/** Join items given in right-to-left visual order; tiny gaps mean the same word. */
const LTR_TOKEN = /^[0-9A-Za-z.,×x*+\-–/%]+$/;
const lineText = (itemsIn: TextItem[]) => {
  // restore left-to-right reading order of runs of Latin/number tokens embedded in RTL text
  const items: TextItem[] = [];
  let run: TextItem[] = [];
  const flush = () => {
    items.push(...run.reverse());
    run = [];
  };
  for (const it of itemsIn) {
    if (LTR_TOKEN.test(cleanText(it.str))) run.push(it);
    else {
      flush();
      items.push(it);
    }
  }
  flush();
  let out = '';
  items.forEach((it, i) => {
    const s = cleanText(it.str);
    if (!s) return;
    if (i > 0 && out) {
      const prev = items[i - 1];
      const gap = Math.min(Math.abs(prev.x - (it.x + it.w)), Math.abs(it.x - (prev.x + prev.w)));
      out += gap < 1.2 ? '' : ' ';
    }
    out += s;
  });
  return out.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+/g, ' ').trim();
};

/** Latin codes read left-to-right. */
const codeText = (items: TextItem[]) => {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let out = '';
  sorted.forEach((it, i) => {
    if (i > 0) out += it.x - (sorted[i - 1].x + sorted[i - 1].w) < 2.5 ? '' : ' ';
    out += cleanText(it.str);
  });
  return out.trim();
};

/** Short phrases that only ever appear in a notes cell. */
const NOTE_PHRASE = /^(بدونخصم|لالف|لاللف|للالف|للمتر|بالكيلو|عجله)$/;
/** Lines carrying price-like numbers are data, never header cells. */
const hasPriceNumber = (l: Line) => l.items.some((it) => /^\s*\d+([.,]\d+)+\s*$|^\s*\d{2,}\s*$/.test(cleanText(it.str)));
const TITLE_WORDS = ['قائمه', 'نظام', 'تحديث', 'اسعار'];
/** Address / phone / e-mail footers. */
export const isFooter = (t: string) => /@|العنوان|الخط الساخن|^ت\s*[:/]|\d{8,}/.test(cleanText(t).replace(/[\s,]/g, (m) => (m === ',' ? ',' : ' ')));
const isTitleText = (t: string) => {
  const k = matchKey(t);
  return TITLE_WORDS.some((w) => k.includes(w));
};

/** Classify one header cell text. */
function classifyHeader(text: string, colors: ColorDef[]): Omit<Column, 'x'> | null {
  const k = matchKey(text);
  const t = cleanText(text);
  if (!k || k.length > 30) return null;
  if (k.includes('شكل')) return { type: 'image', label: t };
  if (k.includes('كود')) return { type: 'code', label: t };
  if (k.includes('سعرالعود')) {
    const m = t.match(/(\d+(?:\.\d+)?)\s*م/);
    return { type: 'price_bar', label: t, stockLengthM: m ? Number(m[1]) : null };
  }
  if (k.includes('سعرالمتر')) return { type: 'price_m', label: t };
  if (k.includes('سعرالكيلو')) return { type: 'price_kg', label: t };
  if (k === 'السعر' || k === 'سعر' || k === 'price') return { type: 'price', label: t };
  if (k.startsWith('اسم') || k === 'الصنف' || k === 'القطاع' || k === 'البيان' || k === 'name') return { type: 'name', label: t };
  if (k === 'ملاحظات' || k === 'مالحظات' || k === 'notes') return { type: 'notes', label: t };
  if (k === 'م' || k === 'مسلسل' || k === '#') return { type: 'serial', label: t };
  const cs = detectColors(t, colors);
  if (cs.length && k.length <= 16) return { type: 'color', label: t, colorIds: cs };
  return null;
}

function headerColumns(line: Line, lines: Line[], colors: ColorDef[], exact = false): Column[] | null {
  // gather header items within a vertical band (headers can wrap onto 2–3 lines)
  const band = exact ? line.items : lines.filter((l) => l.page === line.page && Math.abs(l.y - line.y) <= 14 && !isTitleText(lineText(l.items)) && !hasPriceNumber(l)).flatMap((l) => l.items);
  // group by horizontal overlap
  const groups: { x0: number; x1: number; items: TextItem[] }[] = [];
  for (const it of [...band].sort((a, b) => a.x - b.x)) {
    const g = groups.find((gg) => it.x <= gg.x1 + 4 && it.x + it.w >= gg.x0 - 4 && (Math.abs(it.x + it.w / 2 - (gg.x0 + gg.x1) / 2) < 22 || (it.x >= gg.x0 - 2 && it.x + it.w <= gg.x1 + 2)));
    if (g) {
      g.items.push(it);
      g.x0 = Math.min(g.x0, it.x);
      g.x1 = Math.max(g.x1, it.x + it.w);
    } else groups.push({ x0: it.x, x1: it.x + it.w, items: [it] });
  }
  const cols: Column[] = [];
  for (const g of groups) {
    const text = [...g.items].sort((a, b) => b.y - a.y || b.x - a.x).map((i) => cleanText(i.str)).join(' ');
    const c = classifyHeader(text, colors);
    if (c) cols.push({ ...c, x: (g.x0 + g.x1) / 2 });
  }
  for (const c of cols) {
    if (c.type !== 'price_bar' || c.stockLengthM) continue;
    const others = cols.filter((o) => o !== c).map((o) => o.x);
    const near = band
      .filter((it) => {
        const cx = it.x + it.w / 2;
        return Math.abs(cx - c.x) <= 70 && others.every((ox) => Math.abs(cx - c.x) < Math.abs(cx - ox)) && !/سعر\s*المتر/.test(cleanText(it.str));
      })
      .sort((a, b) => b.x - a.x);
    const t = near.map((i) => cleanText(i.str)).join(' ');
    const m = t.match(/\(?\s*(\d+(?:\.\d+)?)\s*\(?\s*م(تر)?/);
    if (m) c.stockLengthM = Number(m[1]);
  }
  const types = new Set(cols.map((c) => c.type));
  const priceish = ['price_m', 'price_bar', 'price_kg', 'price', 'color'].some((t) => types.has(t as ColType));
  const meaningful = cols.filter((c) => c.type !== 'image').length;
  if (!priceish || meaningful < 2) return null;
  return cols.sort((a, b) => a.x - b.x);
}

function contextFromTitle(text: string, prev: SectionContext, colors: ColorDef[]): SectionContext {
  const k = matchKey(text);
  const isMainTitle = k.includes('قائمه') || k.includes('نظام');
  const ctx: SectionContext = isMainTitle ? { title: text, systemFamily: null, colorIds: [], discountEligible: null, categoryHint: null } : { ...prev, title: text };
  if (k.includes('جرار')) ctx.systemFamily = 'sliding';
  else if (k.includes('مفصلي') || k.includes('مفصل')) ctx.systemFamily = ctx.systemFamily ?? 'casement';
  if (k.includes('تكميلي') || k.includes('مساعده')) ctx.systemFamily = 'complementary';
  if (k.includes('مفصلي') && !k.includes('جرار')) ctx.systemFamily = k.includes('تكميلي') ? 'complementary' : 'casement';
  const cs = detectColors(text, colors);
  if (cs.length) ctx.colorIds = cs;
  if (k.includes('بدونخصم')) ctx.discountEligible = false;
  else if (isMainTitle || !prev.title) ctx.discountEligible = null;
  const cat = categoryFromText(k);
  if (cat) ctx.categoryHint = cat;
  return ctx;
}

export function categoryFromText(k: string): string | null {
  if (k.includes('ماكين')) return 'machine';
  if (k.includes('حديد')) return 'reinforcement';
  if (k.includes('مسامير') || k.includes('بنط')) return 'installation';
  if (k.includes('سليكون') || k.includes('سيليكون') || k.includes('فووم') || k.includes('بالستيك') || k.includes('بلاستيك')) return 'consumable';
  if (k.includes('سلك')) return 'screen';
  if (k.includes('شاور')) return 'other';
  if (k.includes('سبلون') || k.includes('مقابض') || k.includes('مفصالت') || k.includes('مفصلات') || k.includes('كوالين') || k.includes('تسكيك') || k.includes('فولدنج') || k.includes('قالب')) return 'hardware';
  return null;
}

/** Fallback when no header exists anywhere: infer price & serial columns from data alignment. */
function inferColumns(lines: Line[]): Column[] {
  const nums: number[] = [];
  const arabicX: number[] = [];
  const pageMaxX = Math.max(...lines.flatMap((l) => l.items.map((i) => i.x + i.w)));
  for (const l of lines)
    for (const it of l.items) {
      const c = it.x + it.w / 2;
      if (isNumericToken(it.str)) nums.push(c);
      else if (hasArabic(it.str)) arabicX.push(c);
    }
  const clusters: { x: number; n: number }[] = [];
  for (const x of nums.sort((a, b) => a - b)) {
    const c = clusters.find((cc) => Math.abs(cc.x - x) <= 14);
    if (c) {
      c.x = (c.x * c.n + x) / (c.n + 1);
      c.n++;
    } else clusters.push({ x, n: 1 });
  }
  arabicX.sort((a, b) => a - b);
  const medArabic = arabicX.length ? arabicX[Math.floor(arabicX.length / 2)] : pageMaxX / 2;
  const cols: Column[] = [];
  for (const c of clusters.filter((cc) => cc.n >= 3)) {
    if (c.x > pageMaxX - 40) cols.push({ type: 'serial', x: c.x, label: '(serial)' });
    else if (c.x < medArabic - 60) cols.push({ type: 'price', x: c.x, label: '(price)' });
  }
  const price = cols.filter((c) => c.type === 'price').sort((a, b) => a.x - b.x)[0];
  if (price) {
    cols.push({ type: 'name', x: medArabic, label: '(name)' });
    const left = arabicX.filter((x) => x < price.x - 40);
    if (left.length >= 2) cols.push({ type: 'notes', x: left[Math.floor(left.length / 2)], label: '(notes)' });
  }
  return cols.sort((a, b) => a.x - b.x);
}

export function parseTable(items: TextItem[], colors: ColorDef[] = DEFAULT_COLORS): TableParseResult {
  const lines = clusterLines(items);
  const allText = lines.map((l) => lineText(l.items)).join('\n');
  const rows: RawRow[] = [];
  const titles: { page: number; text: string }[] = [];
  const headerPages: number[] = [];
  let columns: Column[] | null = null;
  let ctx: SectionContext = { title: '', systemFamily: null, colorIds: [], discountEligible: null, categoryHint: null };
  const pages = [...new Set(lines.map((l) => l.page))];
  const globalFallback = inferColumns(lines);

  for (const page of pages) {
    const pl = lines.filter((l) => l.page === page);
    const pageFallback = inferColumns(pl);
    const fallback = pageFallback.some((c) => c.type === 'price') ? pageFallback : globalFallback;
    // columns inherited from an earlier page must line up with this page's numbers
    const fits = (cols: Column[] | null) => {
      if (!cols) return false;
      const pc = cols.filter((c) => c.type.startsWith('price') || c.type === 'color');
      const nums = pl.flatMap((l) => l.items).filter((it) => isNumericToken(it.str) && /\d[.,]\d|\d{2,}/.test(it.str));
      if (!nums.length) return true;
      const ok = nums.filter((it) => pc.some((c) => Math.abs(c.x - (it.x + it.w / 2)) <= 30)).length;
      return ok >= nums.length * 0.5;
    };
    // detect header lines on this page
    const cand = pl.filter((l) => !isTitleText(lineText(l.items)) && !hasPriceNumber(l) && headerColumns(l, pl, colors));
    const clustersH: Line[][] = [];
    for (const l of cand) {
      const c = clustersH.find((cl) => cl.some((x) => Math.abs(x.y - l.y) <= 24));
      if (c) c.push(l);
      else clustersH.push([l]);
    }
    const headerYs: { y: number; y0: number; y1: number; cols: Column[] }[] = [];
    for (const cl of clustersH) {
      const y0 = Math.min(...cl.map((l) => l.y)) - 6;
      const y1 = Math.max(...cl.map((l) => l.y)) + 6;
      const bandLines = pl.filter((l) => l.y >= y0 && l.y <= y1 && !isTitleText(lineText(l.items)) && !hasPriceNumber(l));
      const merged: Line = { page, y: (y0 + y1) / 2, items: bandLines.flatMap((l) => l.items) };
      const cols = headerColumns(merged, [merged], colors, true);
      const serialFb = pageFallback.find((c) => c.type === 'serial');
      if (cols && serialFb && !cols.some((c) => c.type === 'serial') && cols.every((c) => Math.abs(c.x - serialFb.x) > 30)) cols.push(serialFb);
      if (cols) headerYs.push({ y: y1, y0, y1, cols });
    }
    if (headerYs.length) headerPages.push(page);
    const inheritedOk = fits(columns);
    const isHeaderLine = (l: Line) => headerYs.some((h) => l.y >= h.y0 && l.y <= h.y1) && !isTitleText(lineText(l.items));
    const colsAt = (y: number): Column[] => {
      const above = headerYs.filter((h) => h.y > y).sort((a, b) => a.y - b.y)[0];
      if (above) columns = above.cols;
      else if (!headerYs.some((h) => h.y > y) && columns && !inheritedOk) columns = null;
      return columns ?? fallback;
    };

    // anchors: lines containing a numeric token aligned with a price-type column
    type L2 = Line & { cols: Column[]; anchor: boolean };
    const l2: L2[] = pl
      .filter((l) => !isHeaderLine(l))
      .map((l) => {
        const cols = colsAt(l.y);
        const priceCols = cols.filter((c) => c.type.startsWith('price') || c.type === 'color');
        const anchor = !isTitleText(lineText(l.items)) && !isFooter(lineText(l.items)) && l.items.some((it) => isNumericToken(it.str) && cleanText(it.str) !== '-' && priceCols.some((c) => Math.abs(c.x - (it.x + it.w / 2)) <= 30));
        return { ...l, cols, anchor };
      });
    const anchorYs = l2.filter((l) => l.anchor).map((l) => l.y);
    const gaps = anchorYs.slice(1).map((y, i) => Math.abs(anchorYs[i] - y)).filter((g) => g > 3).sort((a, b) => a - b);
    const pitch = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 20;
    const maxDy = Math.min(24, Math.max(5, pitch * 0.6));

    const priceColsOf = (l: L2) =>
      new Set(
        l.items
          .filter((it) => isNumericToken(it.str))
          .map((it) => {
            const cx = it.x + it.w / 2;
            let best: Column | null = null;
            for (const c of l.cols) if ((c.type.startsWith('price') || c.type === 'color') && Math.abs(c.x - cx) <= 30 && (!best || Math.abs(c.x - cx) < Math.abs(best.x - cx))) best = c;
            return best;
          })
          .filter(Boolean),
      );
    const anchorList = l2.filter((l) => l.anchor);
    for (let i = 0; i < anchorList.length - 1; i++) {
      const a = anchorList[i];
      const b = anchorList[i + 1];
      const ca = priceColsOf(a);
      const cb = priceColsOf(b);
      const disjoint = [...cb].every((c) => !ca.has(c));
      if (disjoint && Math.abs(a.y - b.y) <= Math.max(10, pitch * 0.45)) {
        b.anchor = false; // merge b into a (it will attach as a member)
        a.items.push(...b.items);
        b.items = [];
      }
    }
    const groups = new Map<L2, L2[]>();
    for (const l of l2) if (l.anchor) groups.set(l, [l]);
    const anchors = l2.filter((l) => l.anchor);
    const orphans: L2[] = [];
    // a price line without any text, paired with a nearby text line that has a serial number
    const textless = (l: L2) => !l.items.some((it) => hasArabic(it.str));
    const hasSerialItem = (l: L2) => l.items.some((it) => /^\d{1,3}$/.test(cleanText(it.str)) && l.cols.some((c) => c.type === 'serial' && Math.abs(c.x - (it.x + it.w / 2)) <= 18));
    const claimed = new Set<L2>();
    for (const l of l2) {
      if (l.anchor || !hasSerialItem(l) || !l.items.some((it) => hasArabic(it.str))) continue;
      const near = anchors.filter((a) => textless(a) && !claimed.has(a) && Math.abs(a.y - l.y) <= Math.max(maxDy, pitch * 1.6)).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
      if (near) {
        claimed.add(near);
        groups.get(near)!.push(l);
        (l as L2 & { done?: boolean }).done = true;
      }
    }
    for (const l of l2) {
      if (l.anchor || (l as L2 & { done?: boolean }).done) continue;
      let best: L2 | null = null;
      let bd = Infinity;
      for (const a of anchors) {
        const d = Math.abs(a.y - l.y);
        if (d < bd) {
          bd = d;
          best = a;
        }
      }
      const hasSerialOrCode = l.items.some((it) => {
        const c = it.x + it.w / 2;
        return l.cols.some((col) => (col.type === 'serial' || col.type === 'code') && Math.abs(col.x - c) <= 25);
      });
      if (best && bd <= maxDy && !isTitleText(lineText(l.items)) && (bd <= maxDy * 0.75 || hasSerialOrCode || !looksLikeTitle(l))) groups.get(best)!.push(l);
      else orphans.push(l);
    }

    // walk page top->bottom to keep section context in order
    const events = [...anchors.map((a) => ({ y: a.y, a })), ...orphans.map((o) => ({ y: o.y, o }))].sort((x, y) => y.y - x.y);
    let ordinal = 0;
    for (const ev of events) {
      if ('o' in ev && ev.o) {
        const text = lineText(ev.o.items);
        if (hasArabic(text) && !/^(العنوان|ت\s|ت:|aksa)/i.test(text) && !text.includes('@')) {
          titles.push({ page, text });
          ctx = contextFromTitle(text, ctx, colors);
        }
        continue;
      }
      const a = (ev as { a: L2 }).a;
      const members = groups.get(a)!;
      const cols = a.cols;
      const priceCols = cols.filter((c) => c.type.startsWith('price') || c.type === 'color');
      const nearest = (x: number, types: ColType[]) => {
        let best: Column | null = null;
        let bd = Infinity;
        for (const c of cols) {
          if (!types.includes(c.type)) continue;
          const d = Math.abs(c.x - x);
          if (d < bd) {
            bd = d;
            best = c;
          }
        }
        return { col: best, d: bd };
      };
      let serial: number | null = null;
      const serialItems: TextItem[] = [];
      const codeItems: TextItem[] = [];
      const nameItems: TextItem[] = [];
      const noteItems: TextItem[] = [];
      const prices: { col: Column | null; raw: string }[] = [];
      const extra: string[] = [];
      let minConf: number | null = null;
      for (const ln of members.sort((x, y) => y.y - x.y)) {
        for (const it of ln.items) {
          if (it.confidence != null) minConf = Math.min(minConf ?? 100, it.confidence);
          const cx = it.x + it.w / 2;
          const s = cleanText(it.str);
          if (!s) continue;
          const ser = nearest(cx, ['serial']);
          if (ser.col && ser.d <= 18 && /^\d{1,3}$/.test(s)) {
            serialItems.push(it);
            continue;
          }
          const cd = nearest(cx, ['code']);
          const nm = nearest(cx, ['name']);
          if (cd.col && cd.d <= 30 && (!nm.col || cd.d < nm.d)) {
            const priceNear = nearest(cx, ['price_m', 'price_bar', 'price_kg', 'price', 'color']);
            if (!isNumericToken(s) || !priceNear.col || priceNear.d > cd.d) {
              codeItems.push(it);
              continue;
            }
          }
          if (isNumericToken(s)) {
            const pc = nearest(cx, ['price_m', 'price_bar', 'price_kg', 'price', 'color']);
            if (pc.col && pc.d <= 30) {
              prices.push({ col: pc.col, raw: s });
              continue;
            }
            // numbers right of the price columns belong to the name (e.g. "5 سم"); left of them are notes
            const minPriceX = Math.min(...priceCols.map((c) => c.x));
            const maxPriceX = Math.max(...priceCols.map((c) => c.x));
            if (priceCols.length && cx > maxPriceX) nameItems.push(it);
            else if (priceCols.length && cx < minPriceX) noteItems.push(it);
            else extra.push(s);
            continue;
          }
          const nt = nearest(cx, ['notes']);
          const im = nearest(cx, ['image']);
          if (NOTE_PHRASE.test(matchKey(s))) noteItems.push(it);
          else if (nt.col && nt.d < 40 && (!nm.col || nt.d < nm.d)) noteItems.push(it);
          else if (im.col && im.d < 25 && (!nm.col || im.d < nm.d)) continue;
          else if (priceCols.length && cx < Math.min(...priceCols.map((c) => c.x)) - 10) noteItems.push(it);
          else nameItems.push(it);
        }
      }
      if (serialItems.length) {
        const st = codeText(serialItems).replace(/\s+/g, '');
        serial = /^\d{1,4}$/.test(st) ? Number(st) : null;
      }
      // name: lines top->bottom, within line right->left
      const byLine = new Map<number, TextItem[]>();
      for (const it of nameItems) {
        const key = [...byLine.keys()].find((y) => Math.abs(y - it.y) <= 2.6) ?? it.y;
        (byLine.get(key) ?? byLine.set(key, []).get(key)!).push(it);
      }
      const nameParts = [...byLine.entries()].sort((x, y) => y[0] - x[0]).map(([, its]) => lineText([...its].sort((p, q) => q.x + q.w / 2 - (p.x + p.w / 2))));
      let name = nameParts.join(' ').trim();
      // split price cell rendered as "339.14 / 250.31": the right-hand half lands next to the name
      const split = name.match(/(?:^|\s)\/\s*(\d+(?:[.,]\d+)?)\s*$/) ?? name.match(/^\s*(\d+(?:[.,]\d+)?)\s*\/\s*/);
      if (split && prices.length === 1) {
        prices[0] = { ...prices[0], raw: `${prices[0].raw}/${split[1]}` };
        name = name.replace(split[0], ' ').replace(/\s+/g, ' ').trim();
      }
      const notes = lineText([...noteItems].sort((p, q) => q.x - p.x));
      if (!name || isFooter(name)) continue;
      ordinal++;
      rows.push({
        page,
        ordinal,
        y: a.y,
        serial,
        code: codeItems.length ? codeText(codeItems) : null,
        name,
        nameParts,
        prices: prices.sort((p, q) => (q.col?.x ?? 0) - (p.col?.x ?? 0)),
        notes,
        context: { ...ctx },
        columns: cols,
        method: a.items[0]?.source ?? 'pdf_text',
        minConfidence: minConf,
        extraNumbers: extra,
      });
    }
  }
  const pagesWithRows = new Set(rows.map((r) => r.page));
  return { rows, titles, headerPages, pagesWithoutRows: pages.filter((p) => !pagesWithRows.has(p)), allText };
}

function looksLikeTitle(l: { items: TextItem[] }): boolean {
  const t = matchKey(lineText(l.items));
  return t.includes('قائمه') || t.includes('نظام') || t.includes('اسعار') || t.includes('ملاحظات') || t.includes('مالحظات');
}
