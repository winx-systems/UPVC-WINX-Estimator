// Real supplier documents (AKSA EGYPT price lists kept in the repository as reference originals).
// Spec acceptance tests T49–T53 plus Kompen / accessory seed values (spec §16).
// Values asserted here are copied from the printed documents — never computed.
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { extractDocument, type Candidate, type ExtractionResult } from '../src/importer';
import { parseCsv } from '../src/importer/spreadsheet';

const ROOT = path.resolve(__dirname, '..');
const DOCS = path.join(ROOT, 'UPVC Pannels & accessories Price List');
const KRAFT_PDF = path.join(DOCS, 'قائمة أسعار قطاعات كرافت ( تحديث 20-11-2026 ).pdf');
const KOMPEN_PDF = path.join(DOCS, 'قائمة أسعار قطاعات كومبن( تحديث 24-10-2026 ).pdf');
const ACC_PDF = path.join(DOCS, 'قائمة أسعار الإكسسوارات ( تحديث 20-11-2026 )-1.pdf');
const KRAFT_CSV = path.join(ROOT, 'KRAFT_LINE_Catalog_2026-11-20.csv');
const have = [KRAFT_PDF, KOMPEN_PDF, ACC_PDF, KRAFT_CSV].every((f) => fs.existsSync(f));

const ctx = {
  brands: [
    { id: 'kompen', names: ['KOMPEN', 'كومبن'] },
    { id: 'kraft-line', names: ['KRAFT LINE', 'Craft Line', 'كرافت لاين', 'كرافت'] },
  ],
  suppliers: [{ id: 'aksa', names: ['AKSA EGYPT', 'أكسا'] }],
};
const load = (f: string) => extractDocument(path.basename(f), new Uint8Array(fs.readFileSync(f)), ctx);
const CSV_COLOR: Record<string, string> = { 'أبيض / بيج': 'white_beige', خشبي: 'wood', 'جراي / أسود': 'gray_black' };
const num = (s: string | null) => (s == null ? null : Number(s));

describe.skipIf(!have)('KRAFT LINE price list vs companion fixture (T49–T53)', () => {
  let r: ExtractionResult;
  let csv: Record<string, string>[];
  beforeAll(async () => {
    r = await load(KRAFT_PDF);
    const rows = parseCsv(fs.readFileSync(KRAFT_CSV, 'utf8'));
    const [h, ...data] = rows;
    csv = data.filter((x) => x.length > 1).map((x) => Object.fromEntries(h.map((k, i) => [k.replace(/^﻿/, ''), x[i] ?? ''])));
  });

  it('T49: ingests all 7 pages and reconciles 66 main rows + 24 auxiliary records', () => {
    expect(r.fileKind).toBe('pdf');
    expect(r.sha256).toBe('1df279886850d13b4a298a14504ffa180f07fd5cdd00484d619bd670198faff6');
    expect(r.stats.pages).toBe(7);
    expect(r.stats.pagesFailed).toEqual([]);
    expect(r.stats.pagesWithoutRows).toEqual([]);
    expect(r.identity.brandId).toBe('kraft-line');
    // the KRAFT list never prints the supplier's name: it must not be guessed (owner selects it)
    expect(r.identity.supplierId).toBeNull();
    expect(r.identity.date).toBe('2026-11-20');
    expect(r.identity.kind).toBe('PROFILE_PRICE_LIST');
    expect(csv).toHaveLength(90);
    expect(r.candidates).toHaveLength(90);
    const main = r.candidates.filter((c) => c.pricePerBar);
    const aux = r.candidates.filter((c) => !c.pricePerBar);
    expect(main).toHaveLength(66);
    expect(aux).toHaveLength(24);
    // every fixture record has exactly one extracted counterpart with identical printed prices
    const unmatched: string[] = [];
    const used = new Set<Candidate>();
    for (const f of csv) {
      const color = CSV_COLOR[f.color_group];
      const m = r.candidates.find(
        (c) =>
          !used.has(c) &&
          c.page === Number(f.source_page) &&
          c.colorGroup === color &&
          c.code === f.normalized_code_candidate &&
          num(c.pricePerM) === (f.price_per_m_egp ? Number(f.price_per_m_egp) : null) &&
          num(c.pricePerBar) === (f.price_per_bar_egp ? Number(f.price_per_bar_egp) : null) &&
          num(c.priceOther) === (f.price_unit_unconfirmed_egp ? Number(f.price_unit_unconfirmed_egp) : null),
      );
      if (m) used.add(m);
      else unmatched.push(f.source_id);
    }
    expect(unmatched).toEqual([]);
  });

  it('T50: KL-S732 keeps exact printed prices per color — no cross-color overwrite', () => {
    const k = r.candidates.filter((c) => c.code === 'KL-S732');
    const by = Object.fromEntries(k.map((c) => [c.colorGroup, [c.pricePerM, c.pricePerBar]]));
    expect(by.white_beige).toEqual(['157.16', '942.97']);
    expect(by.wood).toEqual(['251.75', '1510.48']);
    expect(by.gray_black).toEqual(['264.33', '1586']);
  });

  it('T51: KL315 duplicate names and 41KL-S7 discrepancy are flagged, never auto-merged', () => {
    const kl315 = r.candidates.filter((c) => c.code === 'KL315');
    expect(new Set(kl315.map((c) => c.name)).size).toBeGreaterThan(1);
    expect(kl315.every((c) => c.flags.includes('duplicate_code_conflict'))).toBe(true);
    const suspect = r.candidates.filter((c) => c.flags.includes('code_suspect'));
    expect(suspect.length).toBeGreaterThanOrEqual(2);
    expect(suspect.every((c) => c.codeRaw?.replace(/\s/g, '').toUpperCase().includes('41KL-S7'))).toBe(true);
    // evidence preserved
    expect(suspect[0].evidence.code?.raw).toBeTruthy();
  });

  it('T52: page 7 price unit is unknown — no automatic conversion to a verified unit', () => {
    const p7 = r.candidates.filter((c) => c.page === 7);
    expect(p7).toHaveLength(24);
    expect(p7.every((c) => c.priceUnit === 'unknown' && c.flags.includes('unit_unconfirmed'))).toBe(true);
    expect(p7.every((c) => c.pricePerM === null && c.pricePerBar === null && c.priceOther)).toBe(true);
  });

  it('T53: inferred 6 m stock length is marked as inferred, prices are printed values (decimal exact)', () => {
    const main = r.candidates.filter((c) => c.pricePerBar);
    expect(main.every((c) => c.stockLengthMm === 6000 && c.stockLengthStatus === 'inferred_from_price_ratio')).toBe(true);
    expect(main.every((c) => c.flags.includes('stock_length_inferred'))).toBe(true);
    // printed strings, not ratio-derived numbers
    const kl610 = r.candidates.find((c) => c.code === 'KL610' && c.colorGroup === 'white_beige')!;
    expect(kl610.pricePerM).toBe('113.01');
    expect(kl610.pricePerBar).toBe('678.03');
    expect(kl610.evidence.pricePerBar?.raw).toBe('678.03');
  });
});

describe.skipIf(!have)('KOMPEN price list (spec §16 seed)', () => {
  let r: ExtractionResult;
  beforeAll(async () => {
    r = await load(KOMPEN_PDF);
  });
  const SEED: [string, string, string][] = [
    ['حلق جرار 2 مجرى بدون برور', '1062.4', '177.07'],
    ['حلق جرار 3 مجرى بدون برور', '1532.33', '255.39'],
    ['ضلفة جرار كبيرة', '1532.33', '255.39'],
    ['حلق مونوريل', '1621.88', '270.31'],
    ['باكتة دبل جرار', '238.8', '39.8'],
    ['تراك سلك لطش', '324.45', '54.08'],
  ];

  it('identifies the document and parses every page', () => {
    expect(r.identity.brandId).toBe('kompen');
    expect(r.identity.date).toBe('2026-10-24');
    expect(r.stats.pages).toBe(9);
    expect(r.stats.pagesWithoutRows).toEqual([]);
    expect(r.candidates.some((c) => /@|العنوان/.test(c.name))).toBe(false); // footer lines are not products
  });

  it('page 2 white/beige sliding rows match the spec seed exactly, with the stated 6 m bar', () => {
    const p2 = r.candidates.filter((c) => c.page === 2);
    for (const [name, bar, m] of SEED) {
      const c = p2.find((x) => x.name.replace(/\s+/g, ' ').includes(name.split(' ')[0]) && x.pricePerBar === bar);
      expect(c, name).toBeTruthy();
      expect(c!.pricePerM).toBe(m);
      expect(c!.stockLengthMm).toBe(6000);
      expect(c!.stockLengthStatus).toBe('stated_in_document');
    }
  });

  it('page 9 steel: generic 60/kg with stated 5 m; small screen sash steel 17.66 per metre', () => {
    const steel = r.candidates.find((c) => c.page === 9 && c.name.includes('جميع الحديد'))!;
    expect(steel.priceOther).toBe('60');
    expect(steel.priceUnit).toBe('kg');
    expect(steel.stockLengthMm).toBe(5000);
    const small = r.candidates.find((c) => c.page === 9 && c.name.includes('حديد ضلفة سلك صغيرة'))!;
    expect(small.priceOther).toBe('17.66');
    expect(small.priceUnit).toBe('m');
  });

  it('multi-digit serials are not glued into names; split bar/metre lines are merged', () => {
    expect(r.candidates.some((c) => /^\d+\s/.test(c.name))).toBe(false);
    const door = r.candidates.filter((c) => c.page === 6 && c.name.includes('ضلفة باب مفصلي'));
    expect(door).toHaveLength(1);
    expect([door[0].pricePerM, door[0].pricePerBar]).toEqual(['452.08', '2712.46']);
  });
});

describe.skipIf(!have)('AKSA accessories price list (spec §16 accessory seed)', () => {
  let r: ExtractionResult;
  beforeAll(async () => {
    r = await load(ACC_PDF);
  });
  const find = (page: number, frag: string) => r.candidates.filter((c) => c.page === page && c.name.includes(frag));

  it('is identified as an accessory list without a profile brand', () => {
    expect(r.identity.kind).toBe('ACCESSORY_PRICE_LIST');
    expect(r.identity.brandId).toBeNull();
    expect(r.identity.date).toBe('2026-11-20');
    expect(r.stats.pages).toBe(9);
    expect(r.stats.pagesWithoutRows).toEqual([]);
    expect(new Set(r.candidates.map((c) => c.key)).size).toBe(r.candidates.length);
  });

  it('seed values and units', () => {
    expect(find(1, 'سبلونة جرار 180').map((c) => c.priceOther)).toContain('145.19');
    expect(find(3, 'مقبض بارز (أبيض').map((c) => c.priceOther)).toEqual(['48.3']);
    const single = find(4, 'طقم عجل جرار سنجل')[0];
    expect([single.priceOther, single.priceUnit]).toEqual(['56.7', 'set']);
    expect(find(4, 'طقم عجل جرار دبل')[0].priceOther).toBe('101.85');
    expect(find(4, 'سكاك جرار صاج')[0].priceOther).toBe('3.82');
    expect(find(5, 'مسمار تركيب محارة 8')[0].priceOther).toBe('1.9');
    const screw = find(5, 'مسمار سن بنطة')[0];
    expect([screw.priceOther, screw.priceUnit]).toEqual(['120.75', 'kg']);
    expect(find(5, 'تجميع سؤاس ضلفة سلك')[0].priceOther).toBe('4.2');
    expect(find(5, 'سيليكون ماستيك')[0].priceOther).toBe('43');
    expect(find(5, 'فووم 750')[0].priceOther).toBe('178.5');
    expect(find(6, 'عجلة سلك جرار')[0].priceOther).toBe('5.25');
  });

  it('per-1000 packs with no discount; split cell becomes two flagged candidates', () => {
    const glazing = find(5, 'لينة زجاج');
    expect(glazing).toHaveLength(2);
    const wide = glazing.find((c) => c.name.includes('عريضة'))!;
    const thin = glazing.find((c) => c.name.includes('رفيعة'))!;
    expect([wide.priceOther, wide.priceUnit, wide.packSize, wide.discountEligible]).toEqual(['339.14', 'pack', 1000, false]);
    expect(thin.priceOther).toBe('250.31');
    expect(wide.flags).toContain('split_cell');
    for (const frag of ['طبة مسمار محارة', 'غطاء فتحة مطر']) {
      const c = find(5, frag)[0];
      expect([c.priceUnit, c.packSize, c.discountEligible]).toEqual(['pack', 1000, false]);
    }
    expect(find(5, 'طبة مسمار محارة')[0].priceOther).toBe('157.5');
    expect(find(5, 'غطاء فتحة مطر')[0].priceOther).toBe('504');
  });

  it('thousand separators split by the PDF are rejoined; serials stay out of names', () => {
    expect(find(9, 'ماكينة لحام نيو أكسا')[0].priceOther).toBe('141700');
    expect(find(9, 'ماكينه فريزة ثالثية')[0].priceOther).toBe('132255');
    expect(r.candidates.some((c) => c.page === 9 && /^\d+\s/.test(c.name))).toBe(false);
  });

  it('misleading per-metre column on page 8 is flagged for unit confirmation', () => {
    const roll = find(8, 'لفة سلك بليسية 2 متر')[0];
    expect(roll.pricePerM).toBe('2079');
    expect(roll.flags).toContain('unit_unconfirmed');
    const curtain90 = r.candidates.filter((c) => c.page === 8 && c.name.includes('بليسيه 90'));
    expect(curtain90.map((c) => c.pricePerM)).toEqual(['13608', '13608']);
  });
});
