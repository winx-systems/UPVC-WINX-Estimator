// Bilingual labels for domain enums and diagnostics (Arabic first, Egyptian UPVC terms).
import type { EstimateGate, MaterialCategory, OpeningFamily, PriceStatus, SourceKind, StockLengthStatus, TechStatus, Unit } from '../domain/types';

export type Lang = 'ar' | 'en';
type L = { ar: string; en: string };
const pick = (l: L, lang: Lang) => l[lang];

export const CATEGORY: Record<MaterialCategory, L> = {
  profile: { ar: 'قطاعات', en: 'Profiles' },
  reinforcement: { ar: 'حديد تسليح', en: 'Reinforcement' },
  glass: { ar: 'زجاج', en: 'Glass' },
  igu_component: { ar: 'مكونات زجاج دبل', en: 'IGU components' },
  screen: { ar: 'سلك ومستلزماته', en: 'Screens' },
  mesh: { ar: 'لفات سلك', en: 'Mesh rolls' },
  hardware: { ar: 'إكسسوارات', en: 'Hardware' },
  consumable: { ar: 'مستهلكات', en: 'Consumables' },
  installation: { ar: 'تركيب', en: 'Installation' },
  panel: { ar: 'بانوهات', en: 'Panels' },
  machine: { ar: 'ماكينات وعدد', en: 'Machines & tools' },
  other: { ar: 'أخرى', en: 'Other' },
};
export const catLabel = (c: string, lang: Lang) => (CATEGORY[c as MaterialCategory] ? pick(CATEGORY[c as MaterialCategory], lang) : c);

export const UNIT: Record<Unit, L> = {
  bar: { ar: 'عود', en: 'bar' },
  m: { ar: 'متر', en: 'm' },
  m2: { ar: 'م²', en: 'm²' },
  kg: { ar: 'كيلو', en: 'kg' },
  piece: { ar: 'قطعة', en: 'piece' },
  set: { ar: 'طقم', en: 'set' },
  pack: { ar: 'عبوة', en: 'pack' },
  roll: { ar: 'لفة', en: 'roll' },
  unknown: { ar: 'غير محدد', en: 'unknown' },
};
export const unitLabel = (u: string | null | undefined, lang: Lang) => (u && UNIT[u as Unit] ? pick(UNIT[u as Unit], lang) : '—');

export const FAMILY: Record<OpeningFamily, L> = {
  sliding: { ar: 'جرار', en: 'Sliding' },
  casement: { ar: 'مفصلي', en: 'Casement' },
  fixed: { ar: 'ثابت', en: 'Fixed' },
  tilt: { ar: 'قلاب', en: 'Tilt' },
  tilt_turn: { ar: 'مفصلي قلاب', en: 'Tilt & turn' },
  door: { ar: 'باب', en: 'Door' },
  folding: { ar: 'فولدنج', en: 'Folding' },
  banda: { ar: 'باندا', en: 'Banda' },
  mixed: { ar: 'مختلط', en: 'Mixed' },
};
export const familyLabel = (f: string, lang: Lang) => (FAMILY[f as OpeningFamily] ? pick(FAMILY[f as OpeningFamily], lang) : f);

export const SYSTEM_FAMILY: Record<string, L> = {
  sliding: { ar: 'جرار', en: 'Sliding' },
  casement: { ar: 'مفصلي', en: 'Casement' },
  complementary: { ar: 'قطاعات تكميلية', en: 'Complementary' },
  door: { ar: 'أبواب', en: 'Doors' },
  folding: { ar: 'فولدنج', en: 'Folding' },
  mixed: { ar: 'مختلط', en: 'Mixed' },
  other: { ar: 'أخرى', en: 'Other' },
};

export const TECH: Record<TechStatus, L & { tone: string }> = {
  DRAFT: { ar: 'مسودة', en: 'Draft', tone: 'neutral' },
  ESTIMATE_ONLY: { ar: 'للتقدير فقط', en: 'Estimate only', tone: 'warn' },
  VERIFIED: { ar: 'معتمد', en: 'Verified', tone: 'ok' },
  RETIRED: { ar: 'متوقف', en: 'Retired', tone: 'neutral' },
};

export const PRICE_STATUS: Record<PriceStatus, L> = {
  PENDING_REVIEW: { ar: 'بانتظار المراجعة', en: 'Pending review' },
  APPROVED: { ar: 'معتمد', en: 'Approved' },
  ARCHIVED: { ar: 'مؤرشف', en: 'Archived' },
};

export const SOURCE: Record<SourceKind, L> = {
  OWNER_INPUT: { ar: 'إدخال المالك', en: 'Owner input' },
  SUPPLIER_PRICE_LIST: { ar: 'قائمة أسعار المورد', en: 'Supplier price list' },
  MANUFACTURER_TECHNICAL_DOCUMENT: { ar: 'مستند فني من المصنع', en: 'Manufacturer technical document' },
  FACTORY_MEASUREMENT: { ar: 'قياس في المصنع', en: 'Factory measurement' },
  ESTIMATE_ASSUMPTION: { ar: 'افتراض تقديري', en: 'Estimate assumption' },
};

export const STOCK_STATUS: Record<StockLengthStatus, L> = {
  confirmed: { ar: 'مؤكد', en: 'Confirmed' },
  stated_in_document: { ar: 'مذكور في المستند', en: 'Stated in document' },
  inferred_from_price_ratio: { ar: 'مستنتج — يحتاج تأكيد', en: 'Inferred — confirm' },
  unknown: { ar: 'غير معروف', en: 'Unknown' },
};

export const GATE: Record<EstimateGate, L & { tone: string; descAr: string; descEn: string }> = {
  BLOCKED: { ar: 'متوقف — بيانات ناقصة', en: 'Blocked', tone: 'err', descAr: 'لا يمكن الحساب حتى تُصحح الأخطاء المذكورة.', descEn: 'Cannot calculate until the listed errors are fixed.' },
  INCOMPLETE: { ar: 'غير مكتمل', en: 'Incomplete', tone: 'err', descAr: 'بعض الأسعار أو القواعد ناقصة — المعروض إجمالي جزئي فقط وليس سعراً نهائياً.', descEn: 'Some prices or rules are missing — only a partial known subtotal is shown.' },
  PROVISIONAL: { ar: 'مبدئي', en: 'Provisional', tone: 'warn', descAr: 'محسوب بالكامل لكنه يعتمد على افتراضات غير معتمدة من المصنع. لا يصلح كقائمة قص للإنتاج.', descEn: 'Fully calculated but relies on unverified assumptions. Not a production cut list.' },
  VERIFIED_ESTIMATE: { ar: 'تقدير معتمد', en: 'Verified estimate', tone: 'ok', descAr: 'كل القواعد والأسعار المستخدمة معتمدة.', descEn: 'All rules and prices used are verified.' },
};

const DIAG: Record<string, L> = {
  invalid_requested_area: { ar: 'المساحة المطلوبة غير صحيحة.', en: 'Requested area is invalid.' },
  invalid_average_size: { ar: 'متوسط العرض/الارتفاع غير صحيح.', en: 'Average width/height invalid.' },
  no_openings: { ar: 'لا توجد فتحات في المشروع.', en: 'The project has no openings.' },
  invalid_width: { ar: 'عرض غير صحيح في الفتحة {code}.', en: 'Invalid width in {code}.' },
  invalid_height: { ar: 'ارتفاع غير صحيح في الفتحة {code}.', en: 'Invalid height in {code}.' },
  invalid_qty: { ar: 'العدد يجب أن يكون رقماً صحيحاً موجباً في {code}.', en: 'Quantity must be a positive integer in {code}.' },
  invalid_leaves: { ar: 'عدد الضلف غير صحيح في {code}.', en: 'Invalid leaf count in {code}.' },
  screen_leaves_without_screen: { ar: 'تم تحديد ضلف سلك بدون نوع سلك في {code}.', en: 'Screen leaves set without a screen type in {code}.' },
  duplicate_opening_code: { ar: 'كود الفتحة مكرر: {code}.', en: 'Duplicate opening code {code}.' },
  no_system: { ar: 'لم يتم اختيار النظام (العلامة/السيستم) للفتحة {code}.', en: 'No system selected for {code}.' },
  no_recipe: { ar: 'لا توجد وصفة تصنيع لهذا النظام ونوع الفتحة ({code}).', en: 'No manufacturing recipe for this system/opening type ({code}).' },
  recipe_invalid: { ar: 'وصفة التصنيع بها خطأ.', en: 'Manufacturing recipe is invalid.' },
  recipe_draft: { ar: 'وصفة التصنيع مسودة — النتيجة لا تصلح كتقدير معتمد.', en: 'Recipe is a draft — not a verified estimate.' },
  recipe_no_production: { ar: 'هذه الوصفة غير مسموح بها للإنتاج.', en: 'This recipe is not allowed for production.' },
  missing_recipe_parameter: { ar: 'قيمة ناقصة في وصفة التصنيع «{recipe}»: {param} (مطلوبة لـ {component} في {code}).', en: 'Missing recipe value in {recipe}: {param} (for {component} in {code}).' },
  formula_error: { ar: 'خطأ في معادلة الوصفة.', en: 'Recipe formula error.' },
  negative_count: { ar: 'نتيجة المعادلة عدد سالب.', en: 'Formula produced a negative count.' },
  non_integer_count: { ar: 'نتيجة المعادلة عدد قطع غير صحيح.', en: 'Formula produced a non-integer piece count.' },
  invalid_dimension: { ar: 'مقاس قطعة غير صحيح (صفر أو سالب).', en: 'Invalid piece dimension.' },
  invalid_glass_size: { ar: 'مقاس زجاج غير صحيح.', en: 'Invalid glass size.' },
  invalid_glass_gap: { ar: 'سمك الفاصل في الزجاج الدبل غير صحيح.', en: 'Invalid IGU gap.' },
  glazing_layers_mismatch: { ar: 'عدد ألواح الزجاج لا يطابق نوع الزجاج.', en: 'Pane count does not match glazing type.' },
  geometry_split_sum: { ar: 'مجموع أجزاء التقسيم لا يساوي المقاس.', en: 'Split sizes do not sum to the parent size.' },
  geometry_invalid_split: { ar: 'تقسيم غير صحيح.', en: 'Invalid split.' },
  unsupported_geometry: { ar: 'هذا الشكل غير مدعوم بعد في الحساب التفصيلي.', en: 'Geometry not supported yet.' },
  margin_out_of_range: { ar: 'نسبة هامش الربح يجب أن تكون أقل من 100%.', en: 'Margin must be below 100%.' },
  negative_margin: { ar: 'نسبة الربح سالبة.', en: 'Negative margin.' },
  business_rate_not_set: { ar: 'قيمة غير محددة في إعدادات التكلفة: {rate} — لم تُحسب (اعتبرت صفراً).', en: 'Cost setting not set: {rate} (counted as zero).' },
  brand_placeholder: { ar: 'العلامة التجارية بدون بيانات بعد.', en: 'Brand has no data yet.' },
  mix_must_sum_100: { ar: 'مجموع نسب أنواع الفتحات يجب أن يساوي 100%.', en: 'Opening-type shares must sum to 100%.' },
  material_ambiguous: { ar: '«{item}»: يوجد أكثر من صنف مطابق في الكتالوج — اختر الصنف المستخدم من «حصر الخامات» (زر اختيار الصنف).', en: '"{item}": several catalog items match — choose one in the bill of materials.' },
  material_missing: { ar: '«{item}»: لا يوجد صنف مربوط به في الكتالوج — اختر الصنف من «حصر الخامات» أو أضفه في الأصناف والأسعار.', en: '"{item}": no catalog item linked — choose one in the bill of materials or add it to the catalog.' },
  price_missing: { ar: '«{item}»: الصنف بدون سعر معتمد.', en: '"{item}": item has no approved price.' },
  price_pending_review: { ar: '«{item}»: سعر الصنف ما زال في انتظار المراجعة والاعتماد.', en: '"{item}": price is still pending review.' },
  price_unit_unconfirmed: { ar: '«{item}»: وحدة السعر غير مؤكدة — حددها في الأصناف والأسعار.', en: '"{item}": price unit unconfirmed.' },
  missing_stock_length: { ar: '«{item}»: طول العود غير معروف — أدخله في بيانات الصنف.', en: '"{item}": bar length unknown.' },
  missing_cutting_settings: { ar: '«{item}»: لا يمكن حساب عدد العيدان — أدخل سمك سلاح المنشار وتشذيب طرف العود في «التكاليف والربح».', en: '"{item}": set saw kerf and end trim in Costs to compute bars.' },
  piece_longer_than_stock: { ar: '«{item}»: قطعة طولها {length} مم أطول من العود ({stock} مم).', en: '"{item}": a {length} mm piece is longer than the {stock} mm bar.' },
  missing_kg_per_m: { ar: '«{item}»: السعر بالكيلو لكن وزن المتر (كجم/م) غير معروف — أدخله في بيانات الصنف.', en: '"{item}": priced per kg but kg/m is unknown.' },
  unit_mismatch: { ar: '«{item}»: الصنف مسعّر بوحدة «{price}» بينما الوصفة تحسب الكمية بوحدة «{need}» — صحح وحدة سعر الصنف أو اختر صنفاً آخر.', en: '"{item}": priced per {price} but the recipe counts it in {need} — fix the item unit or choose another item.' },
  missing_roll_size: { ar: '«{item}»: مقاس لفة السلك (العرض والطول) غير معروف.', en: '"{item}": mesh roll size unknown.' },
  mesh_cut_exceeds_roll: { ar: '«{item}»: قطعة سلك عرضها {width} مم أعرض من اللفة ({roll} مم).', en: '"{item}": a {width} mm mesh piece is wider than the {roll} mm roll.' },
  missing_pack_size: { ar: '«{item}»: عدد القطع في العبوة غير معروف.', en: '"{item}": pack size unknown.' },
  cost_not_computable: { ar: '«{item}»: لا يمكن حساب التكلفة بالبيانات الحالية.', en: '"{item}": cost cannot be computed.' },
};
export function diagText(code: string, params: Record<string, unknown> | undefined, lang: Lang): string {
  const d = DIAG[code];
  let s = d ? d[lang] : code;
  for (const [k, v] of Object.entries(params ?? {})) s = s.replace(`{${k}}`, String(v ?? ''));
  return s.replace(/\{[a-z]+\}/g, '');
}

export const LINE_STATUS: Record<string, L & { tone: string }> = {
  priced: { ar: 'مسعّر', en: 'Priced', tone: 'ok' },
  missing_price: { ar: 'بدون سعر', en: 'No price', tone: 'err' },
  missing_material: { ar: 'صنف غير محدد', en: 'No material', tone: 'err' },
  missing_data: { ar: 'بيانات ناقصة', en: 'Missing data', tone: 'err' },
  ambiguous: { ar: 'أكثر من صنف مطابق', en: 'Ambiguous', tone: 'warn' },
  unit_unconfirmed: { ar: 'الوحدة غير مؤكدة', en: 'Unit unconfirmed', tone: 'warn' },
};

export const ISSUE_AR: Record<string, L> = {
  no_price: { ar: 'لا يوجد سعر', en: 'No price' },
  unit_unknown: { ar: 'الوحدة غير معروفة', en: 'Unit unknown' },
  stock_length_unconfirmed: { ar: 'طول العود يحتاج تأكيد', en: 'Confirm bar length' },
  code_unconfirmed: { ar: 'أكّد الكود', en: 'Confirm code' },
  ambiguous_number: { ar: 'رقم غير واضح', en: 'Unclear number' },
  pack_size_missing: { ar: 'عدد العبوة ناقص', en: 'Pack size missing' },
  no_brand_for_profile: { ar: 'اختر العلامة', en: 'Choose brand' },
};

export const COST_FIELD: Record<string, L> = {
  laborFabricationPerM2: { ar: 'مصنعية التصنيع لكل م²', en: 'Fabrication labour per m²' },
  laborInstallationPerM2: { ar: 'مصنعية التركيب لكل م²', en: 'Installation labour per m²' },
  laborPerOpening: { ar: 'مصنعية لكل فتحة', en: 'Labour per opening' },
  iguAssemblyLaborPerM2: { ar: 'تجميع الزجاج الدبل لكل م²', en: 'IGU assembly per m²' },
  transportFixed: { ar: 'النقل', en: 'Transport' },
  overheadPct: { ar: 'مصاريف عامة %', en: 'Overhead %' },
  contingencyPct: { ar: 'احتياطي %', en: 'Contingency %' },
  taxPct: { ar: 'الضريبة %', en: 'Tax %' },
  kerfMm: { ar: 'سمك سلاح المنشار', en: 'Saw kerf' },
  endTrimMm: { ar: 'تشذيب طرف العود', en: 'Bar end trim' },
};
export function diagTextFull(code: string, params: Record<string, unknown> | undefined, lang: Lang): string {
  const p = { ...(params ?? {}) };
  if (typeof p.rate === 'string' && COST_FIELD[p.rate]) p.rate = COST_FIELD[p.rate][lang];
  for (const k of ['price', 'need'] as const) if (typeof p[k] === 'string') p[k] = (p[k] as string).split('/').map((u) => unitLabel(u, lang)).join(' / ');
  return diagText(code, p, lang);
}
