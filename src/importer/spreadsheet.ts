// XLSX / CSV / pasted-from-Excel import with header synonym mapping.
import { parseSupplierNumber } from '../domain/money';
import { cleanText, matchKey, normalizeCode } from '../domain/text';
import { suggestRole } from '../domain/roles';
import { MATERIAL_CATEGORIES, UNITS, type MaterialCategory, type Unit } from '../domain/types';
import { detectColors, DEFAULT_COLORS, type ColorDef } from './table';
import { flagLabelAr, postProcess, type Candidate, type CandidateFlag } from './interpret';

export type Field =
  | 'code'
  | 'name'
  | 'nameEn'
  | 'category'
  | 'role'
  | 'brand'
  | 'system'
  | 'color'
  | 'unit'
  | 'price'
  | 'pricePerM'
  | 'pricePerBar'
  | 'priceUnconfirmed'
  | 'stockLengthM'
  | 'stockLengthMm'
  | 'packSize'
  | 'kgPerM'
  | 'discount'
  | 'notes'
  | 'page'
  | 'row';

const SYNONYMS: Record<Field, string[]> = {
  code: ['code', 'sku', 'كود', 'الكود', 'كود الصنف', 'كود القطاع', 'normalized_code_candidate', 'normalized code', 'supplier code'],
  name: ['name', 'name_ar', 'اسم', 'الاسم', 'اسم الصنف', 'اسم القطاع', 'الصنف', 'البيان', 'الوصف', 'description'],
  nameEn: ['name_en', 'english name', 'الاسم الانجليزي'],
  category: ['category', 'الفئة', 'التصنيف', 'النوع'],
  role: ['role', 'الدور', 'وظيفة القطاع'],
  brand: ['brand', 'الماركة', 'البراند', 'العلامة'],
  system: ['system', 'النظام', 'series', 'السيستم'],
  color: ['color', 'colour', 'color_group', 'اللون', 'مجموعة اللون'],
  unit: ['unit', 'sale_unit', 'الوحدة', 'وحدة البيع', 'وحدة السعر'],
  price: ['price', 'السعر', 'unit price', 'سعر الوحدة', 'price_egp'],
  pricePerM: ['price_per_m', 'price_per_m_egp', 'سعر المتر', 'price per m', 'meter price'],
  pricePerBar: ['price_per_bar', 'price_per_bar_egp', 'سعر العود', 'bar price'],
  priceUnconfirmed: ['price_unit_unconfirmed_egp', 'price_unconfirmed'],
  stockLengthM: ['stock_length_m', 'stock_length_m_candidate', 'طول العود', 'طول العود (م)', 'bar length m'],
  stockLengthMm: ['stock_length_mm', 'طول العود (مم)'],
  packSize: ['pack_size', 'العبوة', 'عدد العبوة', 'pack'],
  kgPerM: ['kg_per_m', 'كجم/م', 'وزن المتر', 'weight per m'],
  discount: ['discount_eligible', 'خصم', 'يخضع للخصم', 'discount'],
  notes: ['notes', 'ملاحظات', 'warning', 'remarks'],
  page: ['source_page', 'page', 'الصفحة'],
  row: ['source_row', 'row', 'الصف'],
};

export function mapHeader(cells: string[]): Partial<Record<Field, number>> {
  const out: Partial<Record<Field, number>> = {};
  cells.forEach((c, i) => {
    const k = matchKey(c);
    if (!k) return;
    for (const [f, syns] of Object.entries(SYNONYMS) as [Field, string[]][]) {
      if (out[f] !== undefined) continue;
      if (syns.some((s) => matchKey(s) === k)) {
        out[f] = i;
        return;
      }
    }
  });
  return out;
}

/** RFC 4180 CSV parser (also handles BOM and ; or tab delimiters). */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const first = t.split(/\r?\n/, 1)[0] ?? '';
  const delim = (first.match(/\t/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? '\t' : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Safe CSV cell (prevents spreadsheet formula injection on export). */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface SheetData {
  name: string;
  rows: string[][];
}

export async function readXlsx(bytes: Uint8Array): Promise<SheetData[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const out: SheetData[] = [];
  wb.eachSheet((ws) => {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (r) => {
      const vals: string[] = [];
      r.eachCell({ includeEmpty: true }, (cell, col) => {
        const v = cell.value as unknown;
        let s = '';
        if (v == null) s = '';
        else if (typeof v === 'object' && v !== null && 'result' in (v as object)) s = String((v as { result: unknown }).result ?? ''); // formula: take cached result, never execute
        else if (typeof v === 'object' && v !== null && 'richText' in (v as object)) s = (v as { richText: { text: string }[] }).richText.map((x) => x.text).join('');
        else if (v instanceof Date) s = v.toISOString().slice(0, 10);
        else s = String(v);
        vals[col - 1] = s;
      });
      rows.push(Array.from(vals, (x) => x ?? ''));
    });
    out.push({ name: ws.name, rows });
  });
  return out;
}

const UNIT_ALIASES: Record<string, Unit> = { عود: 'bar', bar: 'bar', متر: 'm', m: 'm', 'م': 'm', 'م2': 'm2', m2: 'm2', 'متر مربع': 'm2', كيلو: 'kg', kg: 'kg', قطعة: 'piece', piece: 'piece', pc: 'piece', طقم: 'set', set: 'set', عبوة: 'pack', pack: 'pack', لفة: 'roll', roll: 'roll' };

function parseUnit(s: string): Unit | null {
  const k = cleanText(s).toLowerCase();
  if ((UNITS as string[]).includes(k)) return k as Unit;
  return UNIT_ALIASES[k] ?? null;
}

export function sheetToCandidates(sheet: SheetData, opts: { colors?: ColorDef[]; method: 'xlsx' | 'csv' | 'paste' }): { candidates: Candidate[]; headerRow: number; mapping: Partial<Record<Field, number>>; error?: string } {
  const colors = opts.colors ?? DEFAULT_COLORS;
  let headerRow = -1;
  let mapping: Partial<Record<Field, number>> = {};
  for (let i = 0; i < Math.min(15, sheet.rows.length); i++) {
    const m = mapHeader(sheet.rows[i]);
    const hasName = m.name !== undefined || m.code !== undefined;
    const hasPrice = m.price !== undefined || m.pricePerBar !== undefined || m.pricePerM !== undefined || m.priceUnconfirmed !== undefined;
    if (hasName && (hasPrice || Object.keys(m).length >= 3)) {
      headerRow = i;
      mapping = m;
      break;
    }
  }
  if (headerRow < 0) return { candidates: [], headerRow, mapping, error: 'header_not_found' };
  const get = (r: string[], f: Field) => (mapping[f] !== undefined ? cleanText(r[mapping[f]!] ?? '') : '');
  const cands: Candidate[] = [];
  for (let i = headerRow + 1; i < sheet.rows.length; i++) {
    const r = sheet.rows[i];
    const name = get(r, 'name');
    const codeRaw = get(r, 'code') || null;
    if (!name && !codeRaw) continue;
    const flags: CandidateFlag[] = [];
    const num = (f: Field) => {
      const raw = get(r, f);
      if (!raw) return null;
      const p = parseSupplierNumber(raw);
      if (p.ambiguous) flags.push('ambiguous_number');
      return p.value ? p.value.toFixed() : null;
    };
    const pricePerBar = num('pricePerBar');
    const pricePerM = num('pricePerM');
    const priceUnconf = num('priceUnconfirmed');
    const price = num('price') ?? priceUnconf;
    const unitCell = get(r, 'unit');
    let unit: Unit = pricePerBar ? 'bar' : pricePerM && !price ? 'm' : unitCell ? parseUnit(unitCell) ?? 'unknown' : price ? 'unknown' : 'unknown';
    if (price && !unitCell && !pricePerBar) flags.push('unit_unconfirmed');
    if (priceUnconf && !get(r, 'price')) {
      unit = 'unknown';
      if (!flags.includes('unit_unconfirmed')) flags.push('unit_unconfirmed');
    }
    const slm = num('stockLengthM');
    const slmm = num('stockLengthMm');
    const stock = slmm ? Number(slmm) : slm ? Math.round(Number(slm) * 1000) : null;
    const colorText = get(r, 'color');
    const cs = detectColors(colorText || name, colors);
    const sysText = get(r, 'system');
    const fam = /جرار|sliding/i.test(sysText) ? 'sliding' : /مفصلي|casement/i.test(sysText) ? 'casement' : /تكميلي|complement/i.test(sysText) ? 'complementary' : null;
    const catText = get(r, 'category');
    const roleText = get(r, 'role');
    const roleDef = roleText ? { key: roleText } : suggestRole(name, { systemFamily: fam });
    const cat = (MATERIAL_CATEGORIES as string[]).includes(catText) ? (catText as MaterialCategory) : ((roleDef && 'category' in roleDef ? roleDef.category : null) ?? (pricePerBar ? 'profile' : 'other'));
    const discRaw = matchKey(get(r, 'discount'));
    const discount = discRaw ? (['لا', 'no', 'false', '0', 'بدونخصم'].includes(discRaw) ? false : ['نعم', 'yes', 'true', '1'].includes(discRaw) ? true : null) : null;
    const pageNo = num('page');
    const rowNo = num('row');
    const ev = { raw: r.join(' | ').slice(0, 300), method: opts.method, page: pageNo ? Number(pageNo) : null, row: i + 1, sheet: sheet.name } as const;
    const stockStatus = stock ? (/inferred/i.test(r.join(' ')) ? 'inferred_from_price_ratio' : 'stated_in_document') : 'unknown';
    if (stockStatus === 'inferred_from_price_ratio') flags.push('stock_length_inferred');
    cands.push({
      key: `${sheet.name}-r${i + 1}-c${cs[0] ?? 0}`,
      page: pageNo ? Number(pageNo) : null,
      row: rowNo ? Number(rowNo) : i + 1,
      sheet: sheet.name,
      systemFamily: fam,
      systemLabel: sysText || null,
      colorGroup: cs.length === 1 ? cs[0] : null,
      colorGroups: cs,
      category: cat,
      role: roleDef?.key ?? null,
      codeRaw,
      code: codeRaw ? normalizeCode(codeRaw) : null,
      nameRaw: name,
      name,
      pricePerM,
      pricePerBar,
      priceOther: pricePerBar ? null : price,
      priceUnit: unit,
      packSize: num('packSize') ? Number(num('packSize')) : null,
      stockLengthMm: stock,
      stockLengthStatus: stockStatus,
      kgPerM: num('kgPerM'),
      discountEligible: discount,
      notes: get(r, 'notes'),
      flags: [...new Set(flags)],
      warningsAr: [...new Set(flags)].map(flagLabelAr),
      evidence: { row: ev },
      confidence: flags.length ? 'medium' : 'high',
    });
  }
  return { candidates: postProcess(cands), headerRow, mapping };
}
