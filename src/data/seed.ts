// First-run catalog skeleton. Contains NO supplier prices and NO engineering values:
// prices arrive through the document importer (owner review) and recipe parameters stay
// empty until the owner enters verified data or explicitly accepts an estimate assumption.
import type { Brand, ColorGroup, CostSettings, ProfileSystem, Recipe, Supplier } from '../domain/types';
import { instantiateTemplate, RECIPE_TEMPLATES } from '../domain/recipeTemplates';
import type { AppSettings } from './records';
import type { WinxDb } from './db';

export const SEED_VERSION = '1';

export const SEED_COLORS: ColorGroup[] = [
  { id: 'white_beige', nameAr: 'أبيض / بيج', nameEn: 'White / Beige', aliases: ['أبيض', 'ابيض', 'بيج', 'white', 'beige'] },
  { id: 'wood', nameAr: 'خشبي / جولدن أوك', nameEn: 'Wood / Golden oak', aliases: ['خشبي', 'جولدن أوك', 'جولدن اوك', 'بني', 'wood', 'golden oak'] },
  { id: 'gray_black', nameAr: 'جراي / أسود', nameEn: 'Gray / Black', aliases: ['جراي', 'رمادي', 'أسود', 'اسود', 'gray', 'grey', 'black', 'anthracite'] },
  { id: 'aru', nameAr: 'أرو', nameEn: 'Aru', aliases: ['أرو', 'ارو', 'aru'] },
];

type BrandSeed = { id: string; nameAr: string; nameEn: string; aliases: string[]; status: Brand['status']; notes: string };
export const SEED_BRANDS: BrandSeed[] = [
  { id: 'kompen', nameAr: 'كومبن', nameEn: 'KOMPEN', aliases: ['KOMPEN', 'Kompen', 'كومبن', 'كمبن'], status: 'ACTIVE', notes: 'قائمة أسعار أكسا إيجيبت متاحة. لا توجد مستندات فنية من المصنع بعد.' },
  { id: 'kraft-line', nameAr: 'كرافت لاين', nameEn: 'KRAFT LINE', aliases: ['KRAFT LINE', 'Kraft Line', 'Craft Line', 'CRAFT LINE', 'كرافت لاين', 'كرافت الين', 'كرافت'], status: 'ACTIVE', notes: 'قائمة أسعار 2026-11-20 متاحة. المستندات الفنية لم تُقدَّم بعد — لا تسعير تصنيع معتمد.' },
  { id: 'premier', nameAr: 'بريمير', nameEn: 'PREMIER', aliases: ['PREMIER', 'Premier', 'بريمير', 'بريمير'], status: 'PLACEHOLDER', notes: 'علامة مسجلة بدون بيانات — ارفع قائمة الأسعار والمستندات الفنية.' },
  { id: 'manazel', nameAr: 'منازل', nameEn: 'MANAZEL', aliases: ['MANAZEL', 'Manazel', 'منازل'], status: 'PLACEHOLDER', notes: 'علامة مسجلة بدون بيانات — ارفع قائمة الأسعار والمستندات الفنية.' },
  { id: 'wintek', nameAr: 'وينتك', nameEn: 'WINTEK', aliases: ['WINTEK', 'Wintek', 'وينتك', 'وينتيك'], status: 'PLACEHOLDER', notes: 'علامة مسجلة بدون بيانات — ارفع قائمة الأسعار والمستندات الفنية.' },
];

export const SEED_SUPPLIERS: Omit<Supplier, 'createdAt' | 'updatedAt'>[] = [
  { id: 'aksa', nameAr: 'أكسا إيجيبت', nameEn: 'AKSA EGYPT', aliases: ['AKSA EGYPT', 'AKSA', 'أكسا', 'اكسا', 'أكسا إيجيبت'], contact: '', notes: 'شركة أكسا إيجيبت للاستيراد والتصدير — مورد قوائم كومبن وكرافت لاين والإكسسوارات.', defaultDiscountPct: null, active: true },
];

/** Systems derived from the families printed in the price lists (names only, no technical data). */
const SYSTEMS: { brandId: string; family: ProfileSystem['family']; key: string; nameAr: string; nameEn: string }[] = [
  { brandId: 'kompen', family: 'sliding', key: 'sliding', nameAr: 'كومبن جرار', nameEn: 'KOMPEN Sliding' },
  { brandId: 'kompen', family: 'casement', key: 'casement', nameAr: 'كومبن مفصلي', nameEn: 'KOMPEN Casement' },
  { brandId: 'kompen', family: 'complementary', key: 'complementary', nameAr: 'كومبن قطاعات تكميلية', nameEn: 'KOMPEN Complementary' },
  { brandId: 'kraft-line', family: 'sliding', key: 'sliding', nameAr: 'كرافت لاين جرار', nameEn: 'KRAFT LINE Sliding' },
  { brandId: 'kraft-line', family: 'casement', key: 'casement', nameAr: 'كرافت لاين مفصلي', nameEn: 'KRAFT LINE Casement' },
  { brandId: 'kraft-line', family: 'complementary', key: 'complementary', nameAr: 'كرافت لاين قطاعات تكميلية', nameEn: 'KRAFT LINE Complementary' },
];
export const systemId = (brandId: string, key: string) => `sys_${brandId}_${key}`;

/** Defaults: nothing that changes a price is pre-filled with an invented number. */
export function defaultCostSettings(): CostSettings {
  return {
    currency: 'EGP',
    glassWastePct: '0',
    meshWastePct: '0',
    profileExtraDamagePct: '0',
    kerfMm: null,
    endTrimMm: null,
    minReusableRemnantMm: 500,
    laborFabricationPerM2: null,
    laborInstallationPerM2: null,
    laborPerOpening: null,
    iguAssemblyLaborPerM2: null,
    transportFixed: null,
    overheadPct: null,
    contingencyPct: null,
    pricingMode: 'MARKUP',
    pricingRatePct: '0',
    supplierDiscountPct: '0',
    taxPct: null,
    otherCosts: [],
  };
}

export function defaultAppSettings(): AppSettings {
  return {
    language: 'ar',
    uiMode: 'simple',
    company: { nameAr: 'WINX', nameEn: 'WINX', phone: '', address: '', email: '', taxNumber: '', quoteTermsAr: '', quoteValidityDays: 15 },
    defaultCostSettings: defaultCostSettings(),
    defaultSourceKind: 'OWNER_INPUT',
    onboardingDone: false,
    autoBackupKeep: 20,
  };
}

/** Idempotent: inserts only what is missing, never overwrites owner edits. */
export function seedDatabase(db: WinxDb, now = new Date().toISOString()) {
  db.tx(() => {
    for (const c of SEED_COLORS) if (!db.colors.get(c.id)) db.colors.put(c);
    for (const s of SEED_BRANDS) if (!db.brands.get(s.id)) db.brands.put({ ...s, createdAt: now, updatedAt: now });
    for (const s of SEED_SUPPLIERS) if (!db.suppliers.get(s.id)) db.suppliers.put({ ...s, createdAt: now, updatedAt: now });
    for (const s of SYSTEMS) {
      const id = systemId(s.brandId, s.key);
      if (!db.systems.get(id))
        db.systems.put({ id, brandId: s.brandId, nameAr: s.nameAr, nameEn: s.nameEn, family: s.family, series: '', frameDepthMm: null, chambers: null, status: 'DRAFT', notes: 'اسم النظام مأخوذ من عناوين قائمة الأسعار. البيانات الفنية غير متاحة بعد.', createdAt: now, updatedAt: now });
    }
    // Recipe drafts (all parameters empty). Status DRAFT: not usable for verified estimates.
    for (const s of SYSTEMS.filter((x) => x.family === 'sliding' || x.family === 'casement')) {
      const sid = systemId(s.brandId, s.key);
      const t = RECIPE_TEMPLATES.find((x) => x.family === s.family && x.key.endsWith('.generic'));
      if (!t) continue;
      const rid = `rcp_${s.brandId}_${s.key}`;
      if (db.recipes.get(rid)) continue;
      const r: Recipe = instantiateTemplate(t, { id: rid, systemId: sid, key: `${s.brandId}.${s.key}`, status: 'DRAFT', now, nameSuffix: s.nameAr });
      db.recipes.put(r);
    }
    if (!db.appSettings) db.setSetting('app', defaultAppSettings());
    db.metaSet('seed_version', SEED_VERSION);
  });
}
