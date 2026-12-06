// Approximate values for fast sales quoting ("quick setup").
//
// These are NOT supplier or factory data. They are applied only when the owner explicitly runs the
// quick setup, every value is shown before it is applied, and each one is recorded as an
// ESTIMATE_ASSUMPTION so estimates built on them are PROVISIONAL, never VERIFIED or production.
// Real values entered later by the owner always take precedence (the setup only fills gaps).

export const QUICK_CUTTING = {
  kerfMm: 4,
  endTrimMm: 15,
  noteAr: 'قيمة تقريبية شائعة لمنشار القطاعات — عدّلها بقياس ورشتك',
};

/** Galvanised reinforcement sold per kg, when the item has no weight per metre. */
export const QUICK_STEEL_KG_PER_M = { value: '1', noteAr: 'وزن تقريبي لحديد التسليح (كجم/م) — عدّله بوزن عود فعلي' };

/** A piece-priced item the recipe counts in metres (e.g. screen spline) is assumed to be 1 m per piece. */
export const QUICK_PIECE_LENGTH_MM = { value: 1000, noteAr: 'افتراض: القطعة = متر واحد (السعر في القائمة بالقطعة)' };

/** Fallback mesh roll length when no roll in the same list states its length. */
export const QUICK_MESH_ROLL_LENGTH_MM = { value: 30000, noteAr: 'طول لفة شائع (30 م) — عدّله من بطاقة اللفة' };

/**
 * Default item for a recipe role when the catalog has several candidates (or the item is tagged with
 * another role). Patterns are tried in order; the first that matches an item wins. They follow the
 * names printed in the current price lists; if nothing matches, nothing is linked.
 */
export interface QuickLinkRule {
  role: string;
  patterns: RegExp[];
  /** May use an item of another brand when the system's brand has none (e.g. a generic aluminium rail). */
  anyBrand?: boolean;
  noteAr: string;
}

export const QUICK_LINK_RULES: QuickLinkRule[] = [
  { role: 'fixing_screw', patterns: [/مسمار تركيب.*10\s*سم/], noteAr: 'مسمار 10 سم (الأطول — أمان)' },
  { role: 'glazing_packer', patterns: [/لينة زجاج.*رفيع/], noteAr: 'لينة رفيعة' },
  { role: 'sliding_lock', patterns: [/^سبلونة جرار 100\s*سم/], noteAr: 'سبلونة 100 سم (متوسط ارتفاع ضلفة)' },
  { role: 'sliding_strike', patterns: [/^سكاك جرار صاج/], noteAr: 'سكاك جرار صاج' },
  { role: 'screen_spline', patterns: [/^جوان تثبيت سلك وسط/], noteAr: 'جوان وسط' },
  { role: 'screen_wheel', patterns: [/^عجلة سلك جرار/], noteAr: 'عجلة سلك جرار (وليست عِدّة الشد)' },
  { role: 'screen_corner_assembly', patterns: [/^تجميع سؤاس ضلفة سلك/], noteAr: 'تجميع سؤاس ضلفة سلك' },
  { role: 'mesh_fiber', patterns: [/^لفة سلك فايبر\s*120/], noteAr: 'لفة 120 سم (تكفي أغلب ضلف السلك)' },
  { role: 'steel_frame', patterns: [/جميع الحديد بالكيلو/, /^حديد$/], noteAr: 'حديد بالكيلو' },
  { role: 'steel_sash', patterns: [/جميع الحديد بالكيلو/, /^حديد$/], noteAr: 'حديد بالكيلو' },
  { role: 'aluminum_rail', patterns: [/تراك\s*(ألمونيوم|ألومنيوم|المونيوم|الومنيوم)/], anyBrand: true, noteAr: 'تراك ألومنيوم (من علامة أخرى إن لم يوجد)' },
  { role: 'casement_handle', patterns: [/^مقبض بارز/], noteAr: 'مقبض بارز' },
  { role: 'casement_lock', patterns: [/^سبلونة مفصلي 100\s*سم/], noteAr: 'سبلونة مفصلي 100 سم' },
  { role: 'hinge', patterns: [/^مفصلة 10\s*سم/], noteAr: 'مفصلة 10 سم' },
  { role: 'casement_strike', patterns: [/^سكاك مفصلي 1 ضلفة/], noteAr: 'سكاك مفصلي ضلفة واحدة' },
];

/** Roll width in mm read from a printed name such as "لفة سلك فايبر 120اكسا" or "… 140 سم". */
export function rollWidthFromName(name: string): number | null {
  const m = name.match(/(\d{2,3}(?:\.\d+)?)\s*(?:سم)?/);
  if (!m) return null;
  const cm = Number(m[1]);
  return cm >= 40 && cm <= 400 ? Math.round(cm * 10) : null;
}

/** Roll length in mm when the name states it, e.g. "150 سم * 20 متر". */
export function rollLengthFromName(name: string): number | null {
  const m = name.match(/\*\s*(\d{1,3}(?:\.\d+)?)\s*(?:متر|م\b)/);
  return m ? Math.round(Number(m[1]) * 1000) : null;
}
