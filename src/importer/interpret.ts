// Turn reconstructed rows into draft catalog candidates with per-field evidence
// and explicit review flags. Nothing here activates data; approval is separate.
import { D, parseSupplierNumber } from '../domain/money';
import { cleanText, matchKey, normalizeCode } from '../domain/text';
import { suggestRole } from '../domain/roles';
import type { MaterialCategory, StockLengthStatus, Unit } from '../domain/types';
import { categoryFromText, detectColors, DEFAULT_COLORS, type ColorDef, type RawRow } from './table';

export type CandidateFlag =
  | 'stock_length_inferred'
  | 'stock_length_unknown'
  | 'unit_unconfirmed'
  | 'unit_inferred'
  | 'duplicate_code_conflict'
  | 'duplicate_row'
  | 'code_suspect'
  | 'split_cell'
  | 'ambiguous_number'
  | 'no_price'
  | 'bar_meter_mismatch'
  | 'low_ocr_confidence'
  | 'no_discount'
  | 'color_unknown';

export interface FieldEvidence {
  raw: string | null;
  method: 'pdf_text' | 'ocr' | 'xlsx' | 'csv' | 'paste' | 'derived';
  page: number | null;
  row: number | null;
  sheet?: string | null;
  note?: string;
}

export interface Candidate {
  key: string; // stable identity within the document: p{page}-r{row}-c{colorIdx}[-s{split}]
  page: number | null;
  row: number | null;
  sheet: string | null;
  systemFamily: 'sliding' | 'casement' | 'complementary' | null;
  systemLabel: string | null;
  colorGroup: string | null;
  colorGroups: string[];
  category: MaterialCategory;
  role: string | null;
  codeRaw: string | null;
  code: string | null;
  nameRaw: string;
  name: string;
  pricePerM: string | null;
  pricePerBar: string | null;
  priceOther: string | null;
  priceUnit: Unit; // unit of the primary price
  packSize: number | null;
  stockLengthMm: number | null;
  stockLengthStatus: StockLengthStatus;
  kgPerM: string | null;
  discountEligible: boolean | null;
  notes: string;
  flags: CandidateFlag[];
  warningsAr: string[];
  evidence: Record<string, FieldEvidence>;
  confidence: 'high' | 'medium' | 'low';
}

export interface InterpretContext {
  documentKind: 'PROFILE_PRICE_LIST' | 'ACCESSORY_PRICE_LIST' | 'UNKNOWN';
  colors?: ColorDef[];
}

const FLAG_AR: Record<CandidateFlag, string> = {
  stock_length_inferred: 'طول العود مستنتج من نسبة سعر العود إلى سعر المتر — يحتاج تأكيد.',
  stock_length_unknown: 'طول العود غير مذكور.',
  unit_unconfirmed: 'وحدة السعر غير مذكورة صراحة في المستند — أكّد الوحدة.',
  unit_inferred: 'وحدة السعر مستنتجة من اسم الصنف/الملاحظات — راجعها.',
  duplicate_code_conflict: 'نفس الكود مكرر لمنتج باسم مختلف — لا يتم الدمج تلقائياً.',
  duplicate_row: 'صف مكرر بنفس الكود والاسم واللون.',
  code_suspect: 'الكود المطبوع غير معتاد — تم اقتراح كود مطابق، يرجى التأكيد.',
  split_cell: 'خلية بها أكثر من سعر — تم تقسيمها حسب ترتيب الاسم، راجع التقسيم.',
  ambiguous_number: 'رقم غير واضح التنسيق — لم يتم اعتماده.',
  no_price: 'لا يوجد سعر في الصف.',
  bar_meter_mismatch: 'سعر العود لا يساوي سعر المتر × طول العود.',
  low_ocr_confidence: 'ثقة التعرف الضوئي منخفضة.',
  no_discount: 'مذكور في المستند: بدون خصم.',
  color_unknown: 'اللون غير محدد.',
};

export const flagLabelAr = (f: CandidateFlag) => FLAG_AR[f];

function parsePrice(raw: string): { value: string | null; ambiguous: boolean } {
  const r = parseSupplierNumber(raw);
  return { value: r.value ? r.value.toFixed() : null, ambiguous: r.ambiguous };
}

function unitFromHints(name: string, notes: string, colType: string): { unit: Unit; pack: number | null; inferred: boolean } {
  const k = matchKey(name + ' ' + notes);
  if (colType === 'price_kg') return { unit: 'kg', pack: null, inferred: false };
  if (colType === 'price_m') return { unit: 'm', pack: null, inferred: false };
  if (k.includes('لاللف') || k.includes('للالف') || k.includes('لالف') || k.includes('الالف')) return { unit: 'pack', pack: 1000, inferred: false };
  if (k.includes('بالكيلو') || k.includes('كيلو')) return { unit: 'kg', pack: null, inferred: false };
  if (k.includes('بالمتر') || matchKey(notes) === 'للمتر' || matchKey(notes).startsWith('للمتر')) return { unit: 'm', pack: null, inferred: false };
  if (k.startsWith('لفه') || k.startsWith('لف')) return { unit: 'roll', pack: null, inferred: true };
  if (k.startsWith('طقم')) return { unit: 'set', pack: null, inferred: true };
  return { unit: 'piece', pack: null, inferred: true };
}

function rollDims(name: string): { w: number | null; l: number | null } {
  const t = cleanText(name);
  const w = t.match(/(\d{2,3})\s*سم/);
  const l = t.match(/(\d{1,3})\s*متر/);
  return { w: w ? Number(w[1]) * 10 : null, l: l ? Number(l[1]) * 1000 : null };
}

export function interpretRows(rows: RawRow[], ictx: InterpretContext): Candidate[] {
  const colors = ictx.colors ?? DEFAULT_COLORS;
  const out: Candidate[] = [];
  for (const r of rows) {
    const rowNo = r.serial ?? r.ordinal;
    const name = cleanText(r.name).replace(/\s+/g, ' ');
    const codeRaw = r.code ? cleanText(r.code) : null;
    const code = codeRaw ? normalizeCode(codeRaw) : null;
    const baseEvidence = (raw: string | null, note?: string): FieldEvidence => ({ raw, method: r.method, page: r.page, row: rowNo, note });
    const discount = /بدون\s*خصم/.test(cleanText(r.notes)) ? false : r.context.discountEligible;
    const nameColors = detectColors(name, colors);
    const isProfileDoc = r.columns.some((c) => c.type === 'price_bar' || c.type === 'price_m' || c.type === 'color');
    const family = r.context.systemFamily;
    const roleDef = suggestRole(name, { systemFamily: family });
    let category: MaterialCategory = isProfileDoc && ictx.documentKind !== 'ACCESSORY_PRICE_LIST' ? (roleDef?.category ?? 'profile') : ((roleDef?.category as MaterialCategory | undefined) ?? (categoryFromText(matchKey(name)) as MaterialCategory | null) ?? (r.context.categoryHint as MaterialCategory | null) ?? 'other');
    if (roleDef?.key === 'machine') category = 'machine';
    const common = (): Omit<Candidate, 'key' | 'colorGroup' | 'pricePerM' | 'pricePerBar' | 'priceOther' | 'priceUnit' | 'packSize' | 'stockLengthMm' | 'stockLengthStatus' | 'flags' | 'warningsAr' | 'confidence'> => ({
      page: r.page,
      row: rowNo,
      sheet: null,
      systemFamily: family,
      systemLabel: family === 'sliding' ? 'جرار' : family === 'casement' ? 'مفصلي' : family === 'complementary' ? 'تكميلي' : null,
      colorGroups: [],
      category,
      role: roleDef?.key ?? null,
      codeRaw,
      code,
      nameRaw: r.nameParts.join(' | '),
      name,
      kgPerM: null,
      discountEligible: discount,
      notes: r.notes,
      evidence: { name: baseEvidence(r.nameParts.join(' ')), ...(codeRaw ? { code: baseEvidence(codeRaw) } : {}) },
    });
    const flagsBase: CandidateFlag[] = [];
    if (discount === false) flagsBase.push('no_discount');
    if (r.minConfidence != null && r.minConfidence < 70) flagsBase.push('low_ocr_confidence');

    const cols = new Set(r.prices.map((p) => p.col?.type));
    if (cols.has('price_bar') || cols.has('price_m')) {
      const barRaw = r.prices.find((p) => p.col?.type === 'price_bar')?.raw ?? null;
      const mRaw = r.prices.find((p) => p.col?.type === 'price_m')?.raw ?? null;
      const bar = barRaw ? parsePrice(barRaw) : { value: null, ambiguous: false };
      const m = mRaw ? parsePrice(mRaw) : { value: null, ambiguous: false };
      const flags = [...flagsBase];
      if (bar.ambiguous || m.ambiguous) flags.push('ambiguous_number');
      let stock: number | null = null;
      let status: StockLengthStatus = 'unknown';
      const stated = r.columns.find((c) => c.type === 'price_bar')?.stockLengthM;
      if (stated) {
        stock = Math.round(stated * 1000);
        status = 'stated_in_document';
      } else if (bar.value && m.value && D(m.value).gt(0)) {
        const ratio = D(bar.value).div(m.value);
        const n = ratio.toDecimalPlaces(0);
        if (n.gte(2) && n.lte(8) && ratio.minus(n).abs().div(n).lte(0.003)) {
          stock = n.toNumber() * 1000;
          status = 'inferred_from_price_ratio';
          flags.push('stock_length_inferred');
        } else flags.push('bar_meter_mismatch');
      } else flags.push('stock_length_unknown');
      if (stock && bar.value && m.value && status === 'stated_in_document') {
        const expect = D(m.value).times(stock / 1000);
        if (expect.minus(bar.value).abs().gt(D(bar.value).times(0.003))) flags.push('bar_meter_mismatch');
      }
      if (!bar.value && !m.value) flags.push('no_price');
      // a "per metre" column holding rolls, sets, curtains or pieces: the column unit is not trustworthy
      if (!bar.value && m.value && /^(لف|طقم|ستار|بكر|عجل|كورنر|كبسول|مغناطيس)/.test(matchKey(r.name)) && !matchKey(r.name).includes('بالمتر')) flags.push('unit_unconfirmed');
      const color = r.context.colorIds.length === 1 ? r.context.colorIds[0] : nameColors.length === 1 ? nameColors[0] : null;
      if (!color && category === 'profile') flags.push('color_unknown');
      out.push({
        ...common(),
        key: `p${r.page}-r${r.ordinal}-c0`,
        colorGroup: color,
        colorGroups: r.context.colorIds,
        pricePerM: m.value,
        pricePerBar: bar.value,
        priceOther: null,
        priceUnit: bar.value ? 'bar' : m.value ? 'm' : 'unknown',
        packSize: null,
        stockLengthMm: stock,
        stockLengthStatus: status,
        flags,
        warningsAr: flags.map(flagLabelAr),
        confidence: flags.some((f) => ['ambiguous_number', 'bar_meter_mismatch', 'low_ocr_confidence', 'no_price'].includes(f)) ? 'low' : flags.length ? 'medium' : 'high',
        evidence: { ...common().evidence, ...(barRaw ? { pricePerBar: baseEvidence(barRaw) } : {}), ...(mRaw ? { pricePerM: baseEvidence(mRaw) } : {}), stockLength: { raw: stated ? `${stated} متر (عنوان العمود)` : null, method: 'derived', page: r.page, row: rowNo, note: status } },
      });
      continue;
    }
    if (cols.has('color')) {
      // one candidate per colour column, unit unknown until confirmed
      const colorCols = r.columns.filter((c) => c.type === 'color').sort((a, b) => b.x - a.x);
      colorCols.forEach((cc, idx) => {
        const cell = r.prices.find((p) => p.col === cc);
        if (!cell) return;
        const raw = cell.raw;
        if (raw === '-' || raw === '—') return; // explicitly not offered in this colour
        const pr = parsePrice(raw);
        const flags: CandidateFlag[] = [...flagsBase, 'unit_unconfirmed', 'stock_length_unknown'];
        if (pr.ambiguous) flags.push('ambiguous_number');
        out.push({
          ...common(),
          key: `p${r.page}-r${r.ordinal}-c${idx + 1}`,
          colorGroup: cc.colorIds?.length === 1 ? cc.colorIds[0] : null,
          colorGroups: cc.colorIds ?? [],
          pricePerM: null,
          pricePerBar: null,
          priceOther: pr.value,
          priceUnit: 'unknown',
          packSize: null,
          stockLengthMm: null,
          stockLengthStatus: 'unknown',
          flags,
          warningsAr: flags.map(flagLabelAr),
          confidence: pr.ambiguous ? 'low' : 'medium',
          evidence: { ...common().evidence, priceOther: baseEvidence(raw, `عمود: ${cc.label}`) },
        });
      });
      continue;
    }
    // single price column (accessories etc.)
    const cell = r.prices[0];
    if (!cell) {
      if (r.serial != null && name) {
        out.push({ ...common(), key: `p${r.page}-r${r.ordinal}-c0`, colorGroup: nameColors.length === 1 ? nameColors[0] : null, colorGroups: nameColors, pricePerM: null, pricePerBar: null, priceOther: null, priceUnit: 'unknown', packSize: null, stockLengthMm: null, stockLengthStatus: 'unknown', flags: [...flagsBase, 'no_price'], warningsAr: [flagLabelAr('no_price')], confidence: 'low' });
      }
      continue;
    }
    const parts = cleanText(cell.raw).split('/').map((s) => s.trim()).filter(Boolean);
    const variantsMatch = name.match(/\(([^()]*\/[^()]*)\)/);
    const variantNames = variantsMatch ? variantsMatch[1].split('/').map((s) => s.trim()) : [];
    parts.forEach((part, si) => {
      const pr = parsePrice(part);
      const u = unitFromHints(name, r.notes, cell.col?.type ?? 'price');
      const flags: CandidateFlag[] = [...flagsBase];
      if (pr.ambiguous) flags.push('ambiguous_number');
      if (u.inferred) flags.push('unit_inferred');
      let nm = name;
      if (parts.length > 1) {
        flags.push('split_cell');
        if (variantNames.length === parts.length) nm = name.replace(variantsMatch![0], `(${variantNames[si]})`);
        else nm = `${name} [${si + 1}/${parts.length}]`;
      }
      if (cell.col?.type === 'price_kg' || cell.col?.type === 'price_m') flags.push('unit_inferred');
      const rd = u.unit === 'roll' ? rollDims(nm) : { w: null, l: null };
      // documented bar length / thickness in notes, e.g. "5 متر – 1ملم" (steel)
      const nl = cleanText(r.notes).match(/(\d+(?:\.\d+)?)\s*متر/);
      const th = cleanText(r.notes).match(/(\d+(?:\.\d+)?)\s*(ملم|مم)/);
      const stockFromNotes = category === 'reinforcement' && nl ? Math.round(Number(nl[1]) * 1000) : null;
      out.push({
        ...common(),
        name: nm,
        key: `p${r.page}-r${r.ordinal}-c0${parts.length > 1 ? `-s${si + 1}` : ''}`,
        colorGroup: nameColors.length === 1 ? nameColors[0] : null,
        colorGroups: nameColors,
        pricePerM: null,
        pricePerBar: null,
        priceOther: pr.value,
        priceUnit: u.unit,
        packSize: u.pack,
        stockLengthMm: stockFromNotes,
        stockLengthStatus: stockFromNotes ? 'stated_in_document' : 'unknown',
        ...(category === 'reinforcement' && th ? { notes: `${r.notes} (سمك ${th[1]} مم مذكور)` } : {}),
        flags: [...new Set(flags)],
        warningsAr: [...new Set(flags)].map(flagLabelAr),
        confidence: pr.ambiguous ? 'low' : flags.includes('split_cell') || flags.includes('unit_inferred') ? 'medium' : 'high',
        evidence: { ...common().evidence, priceOther: baseEvidence(cell.raw, cell.col?.label), ...(rd.w ? { roll: { raw: nm, method: 'derived', page: r.page, row: rowNo, note: `roll ${rd.w}×${rd.l ?? '?'} mm` } } : {}) },
        ...(rd.w ? { notes: `${r.notes}${r.notes ? ' — ' : ''}عرض اللفة ${rd.w / 10} سم${rd.l ? `، طول ${rd.l / 1000} م` : ''} (من الاسم)` } : {}),
      });
    });
  }
  return postProcess(out);
}

/** Cross-row checks: duplicate codes with different names, suspicious codes. */
export function postProcess(cands: Candidate[]): Candidate[] {
  const byCode = new Map<string, Candidate[]>();
  for (const c of cands) if (c.code) (byCode.get(c.code) ?? byCode.set(c.code, []).get(c.code)!).push(c);
  const add = (c: Candidate, f: CandidateFlag, extraAr?: string) => {
    if (!c.flags.includes(f)) c.flags.push(f);
    const msg = extraAr ?? flagLabelAr(f);
    if (!c.warningsAr.includes(msg)) c.warningsAr.push(msg);
    c.confidence = 'low';
  };
  for (const [, list] of byCode) {
    const names = new Set(list.map((c) => matchKey(c.name)));
    if (names.size > 1) list.forEach((c) => add(c, 'duplicate_code_conflict'));
    const seen = new Map<string, Candidate>();
    for (const c of list) {
      const k = `${matchKey(c.name)}|${c.colorGroup}|${c.systemFamily}`;
      if (seen.has(k)) add(c, 'duplicate_row');
      else seen.set(k, c);
    }
  }
  const allCodes = new Set(byCode.keys());
  for (const c of cands) {
    if (!c.code) continue;
    const m = c.code.match(/^(\d{1,3})([A-Z]{1,5}-?[A-Z]{0,3}\d*)$/);
    if (m) {
      const rotated = `${m[2]}${m[1]}`;
      if (allCodes.has(rotated)) {
        add(c, 'code_suspect', `الكود المطبوع ${c.codeRaw} — الكود المقترح ${rotated} (موجود في صفحة أخرى). يرجى تأكيد كود المورد.`);
        c.evidence.code = { ...(c.evidence.code ?? { raw: c.codeRaw, method: 'pdf_text', page: c.page, row: c.row }), note: `proposed ${rotated}` };
        c.code = rotated;
      } else add(c, 'code_suspect');
    }
  }
  return cands;
}
