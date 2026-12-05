// Spreadsheet exports (catalog, estimate BOM, cut lists). Cells are written as values,
// never formulas; CSV cells are escaped against formula injection.
import type ExcelJS from 'exceljs';

const loadExcel = async () => ((await import('exceljs')) as unknown as { default: typeof ExcelJS }).default;
import { csvCell } from '../importer/spreadsheet';
import type { CatalogRow } from './catalog';
import type { WinxDb } from '../data/db';
import type { EstimateResult } from '../domain/types';

const num = (s: string | null | undefined) => (s == null || s === '' ? null : Number(s));

const CATALOG_HEAD = ['sku', 'code', 'name_ar', 'name_en', 'brand', 'system', 'category', 'role', 'color_group', 'sale_unit', 'pack_size', 'stock_length_mm', 'stock_length_status', 'kg_per_m', 'price', 'price_unit', 'reference_price_per_m', 'effective_date', 'price_status', 'discount_eligible', 'status', 'archived'];

function catalogRowValues(r: CatalogRow): (string | number | null)[] {
  const m = r.material;
  return [m.sku, m.code, m.nameAr, m.nameEn, r.brandName, r.systemName, m.category, m.role, m.colorGroup, m.saleUnit, m.packSize, m.stockLengthMm, m.stockLengthStatus, num(m.kgPerM), num(r.price?.price), r.price?.unit ?? null, num(r.price?.referencePricePerM), r.price?.effectiveDate ?? null, r.price?.status ?? null, m.discountEligible == null ? null : m.discountEligible ? 'yes' : 'no', m.status, m.archived ? 'yes' : 'no'];
}

export function catalogCsv(rows: CatalogRow[]): string {
  return '﻿' + [CATALOG_HEAD, ...rows.map(catalogRowValues)].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

function styleHeader(ws: ExcelJS.Worksheet) {
  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF137A80' } };
  ws.views = [{ state: 'frozen', ySplit: 1, rightToLeft: true }];
}

export async function exportCatalogXlsx(_db: WinxDb, rows: CatalogRow[]): Promise<Uint8Array> {
  const wb = new (await loadExcel()).Workbook();
  wb.creator = 'WINX Estimator Pro';
  const ws = wb.addWorksheet('Catalog');
  ws.addRow(CATALOG_HEAD);
  for (const r of rows) ws.addRow(catalogRowValues(r));
  styleHeader(ws);
  ws.columns.forEach((c) => (c.width = 16));
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

export async function exportEstimateXlsx(projectName: string, r: EstimateResult): Promise<Uint8Array> {
  const wb = new (await loadExcel()).Workbook();
  wb.creator = 'WINX Estimator Pro';
  const s = wb.addWorksheet('ملخص');
  s.addRow(['المشروع', projectName]);
  s.addRow(['الحالة', r.gate]);
  s.addRow(['تصلح للإنتاج', r.productionAllowed ? 'نعم' : 'لا — تقدير فقط']);
  s.addRow(['المساحة المحسوبة م²', num(r.modeledAreaM2)]);
  s.addRow(['عدد الفتحات', r.modeledCount]);
  s.addRow(['الخامات المعروفة', num(r.totals.knownMaterials)]);
  s.addRow(['الخامات مكتملة', r.totals.materialsComplete ? 'نعم' : 'لا']);
  s.addRow(['المصنعية', num(r.totals.labor)]);
  s.addRow(['النقل', num(r.totals.transport)]);
  s.addRow(['مصاريف عامة', num(r.totals.overhead)]);
  s.addRow(['احتياطي', num(r.totals.contingency)]);
  s.addRow(['سعر البيع قبل الضريبة', num(r.totals.sellingNet)]);
  s.addRow(['الضريبة', num(r.totals.tax)]);
  s.addRow(['الإجمالي', num(r.totals.sellingTotal)]);
  s.addRow(['بنود ناقصة', r.totals.missingLines]);
  s.views = [{ rightToLeft: true }];
  s.getColumn(1).width = 28;
  s.getColumn(2).width = 22;

  const b = wb.addWorksheet('حصر الخامات');
  b.addRow(['الفئة', 'الكود', 'الصنف', 'اللون', 'الكمية الصافية', 'وحدة القياس', 'كمية الشراء', 'وحدة الشراء', 'الهالك', 'سعر الوحدة', 'وحدة السعر', 'الخصم', 'التكلفة', 'الحالة', 'أساس الحساب']);
  for (const l of r.lines) b.addRow([l.category, l.code, l.nameAr, l.colorGroup, num(l.netQty), l.measureUnit, num(l.purchaseQty), l.purchaseUnit, num(l.wasteQty), num(l.unitPrice), l.priceUnit, num(l.discount), num(l.netCost), l.status, l.basis]);
  styleHeader(b);
  b.columns.forEach((c) => (c.width = 14));
  b.getColumn(3).width = 34;

  const c = wb.addWorksheet('قائمة القص');
  c.addRow(['الصنف', 'الكود', 'طول العود', 'رقم العود', 'المصدر', 'القطع (مم)', 'المستخدم', 'المتبقي', 'قابل لإعادة الاستخدام']);
  for (const p of r.cutPlans)
    for (const bar of p.bars) c.addRow([p.materialName, p.code, p.stockLengthMm, bar.index, bar.source, bar.cuts.map((x) => `${x.lengthMm}${x.label ? ` (${x.label})` : ''}`).join(' + '), bar.usedMm, bar.leftoverMm, bar.reusable ? 'نعم' : 'لا']);
  styleHeader(c);
  c.getColumn(6).width = 60;
  if (!r.productionAllowed) c.addRow(['تنبيه: هذه القائمة تقديرية وليست قائمة قص معتمدة للإنتاج.']);

  const a = wb.addWorksheet('الافتراضات');
  a.addRow(['البند', 'القيمة', 'الوحدة', 'المصدر', 'الدليل', 'النطاق']);
  for (const x of r.assumptions) a.addRow([x.labelAr, x.value, x.unit, x.source, x.evidence, x.scope]);
  styleHeader(a);
  a.getColumn(1).width = 40;
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
