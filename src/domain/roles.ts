// Material roles: functional slots that recipes reference. A role is not a SKU;
// the resolver maps (system, colour, role) to one physical material or reports
// missing/ambiguous. Keyword rules only *suggest* roles during import; the owner confirms.
import type { MaterialCategory, Unit } from './types';
import { matchKey } from './text';

export interface RoleDef {
  key: string;
  category: MaterialCategory;
  ar: string;
  en: string;
  /** Keyword groups: every keyword in a group must appear (normalized) for the group to match. */
  match?: string[][];
  exclude?: string[];
  defaultUnit?: Unit;
}

export const ROLES: RoleDef[] = [
  // ---- sliding profiles
  { key: 'frame_sliding_3glass', category: 'profile', ar: 'حلق جرار 3 ضلفة زجاج', en: 'Sliding frame, 3 glass leaves', match: [['حلق', '3', 'ضلف', 'زجاج']] },
  { key: 'frame_sliding_3track_trim', category: 'profile', ar: 'حلق جرار 3 مجرى ببرور/ببار', en: '3-track sliding frame with trim', match: [['حلق', '3', 'مجري', 'ببرور'], ['حلق', '3', 'مجري', 'ببار']] },
  { key: 'frame_sliding_3track', category: 'profile', ar: 'حلق جرار 3 مجرى بدون برور', en: '3-track sliding frame, no trim', match: [['حلق', '3', 'مجري']] },
  { key: 'frame_sliding_2track_trim', category: 'profile', ar: 'حلق جرار 2 مجرى ببرور/ببار', en: '2-track sliding frame with trim', match: [['حلق', '2', 'مجري', 'ببرور'], ['حلق', '2', 'مجري', 'ببار']] },
  { key: 'frame_sliding_2track', category: 'profile', ar: 'حلق جرار 2 مجرى', en: '2-track sliding frame', match: [['حلق', '2', 'مجري']] },
  { key: 'monorail_frame', category: 'profile', ar: 'حلق مونوريل', en: 'Monorail frame', match: [['حلق', 'مونوريل']] },
  { key: 'monorail_mullion', category: 'profile', ar: 'سقاس مونوريل', en: 'Monorail mullion', match: [['سقاس', 'مونو']] },
  { key: 'screen_mullion', category: 'profile', ar: 'سقاس ضلفة سلك', en: 'Screen sash crosspiece', match: [['سقاس', 'سلك'], ['سواس', 'سلك']], exclude: ['تجميع'] },
  { key: 'mullion_sliding', category: 'profile', ar: 'سقاس جرار', en: 'Sliding mullion', match: [['سقاس', 'جرار']] },
  { key: 'screen_sash_large', category: 'profile', ar: 'ضلفة سلك كبيرة', en: 'Large screen sash', match: [['ضلفه', 'سلك', 'كبير']], exclude: ['حديد', 'تجميع'] },
  { key: 'screen_sash', category: 'profile', ar: 'ضلفة سلك', en: 'Screen sash', match: [['ضلفه', 'سلك']], exclude: ['حديد', 'تجميع'] },
  { key: 'sash_sliding_large', category: 'profile', ar: 'ضلفة جرار كبيرة', en: 'Large sliding sash', match: [['ضلفه', 'جرار', 'كبير']] },
  { key: 'sash_sliding', category: 'profile', ar: 'ضلفة شباك جرار', en: 'Sliding window sash', match: [['ضلفه', 'جرار']] },
  { key: 'bead_sliding_double', category: 'profile', ar: 'باكتة دبل جرار', en: 'Sliding glazing bead, double', match: [['باكته', 'دبل', 'جرار']] },
  { key: 'bead_sliding_single', category: 'profile', ar: 'باكتة سنجل جرار', en: 'Sliding glazing bead, single', match: [['باكته', 'سنجل', 'جرار']] },
  { key: 'interlock_sliding_large', category: 'profile', ar: 'طبة + سكينة كبيرة', en: 'Interlock, large', match: [['طبه', 'سكينه', 'كبير']] },
  { key: 'interlock_sliding', category: 'profile', ar: 'طبة + سكينة', en: 'Interlock (tabba + sekkina)', match: [['طبه', 'سكينه'], ['سكينه', 'طبه']] },
  { key: 'aluminum_rail', category: 'profile', ar: 'تراك ألومنيوم', en: 'Aluminium running rail', match: [['تراك', 'المونيوم'], ['تراك', 'الومنيوم']] },
  { key: 'screen_track', category: 'profile', ar: 'تراك سلك لطش', en: 'Screen track (add-on)', match: [['تراك', 'سلك']] },
  // ---- casement / door profiles
  { key: 'frame_casement_trim', category: 'profile', ar: 'حلق مفصلي ببرور/ببار', en: 'Casement frame with trim', match: [['حلق', 'مفصلي', 'ببرور'], ['حلق', 'مفصلي', 'ببار']] },
  { key: 'frame_casement', category: 'profile', ar: 'حلق مفصلي بدون برور', en: 'Casement frame', match: [['حلق', 'مفصلي']] },
  { key: 'sash_door_in', category: 'profile', ar: 'ضلفة باب مفصلي فتح للداخل', en: 'Door sash, opens inward', match: [['ضلفه', 'باب', 'للداخل']] },
  { key: 'sash_door_out', category: 'profile', ar: 'ضلفة باب مفصلي فتح للخارج', en: 'Door sash, opens outward', match: [['ضلفه', 'باب', 'للخارج']] },
  { key: 'sash_casement_window', category: 'profile', ar: 'ضلفة شباك مفصلي', en: 'Casement window sash', match: [['ضلفه', 'شباك', 'مفصلي']] },
  { key: 'mullion_casement', category: 'profile', ar: 'سقاس مفصلي', en: 'Casement mullion/transom', match: [['سقاس', 'مفصلي']] },
  { key: 'bouclier_casement', category: 'profile', ar: 'بوكلير مفصلي', en: 'Casement bouclier (T-mullion for double leaf)', match: [['بوكلير']], exclude: ['نهايه'] },
  { key: 'bead_casement_double', category: 'profile', ar: 'باكتة دبل مفصلي', en: 'Casement bead, double', match: [['باكته', 'دبل']] },
  { key: 'bead_casement_single', category: 'profile', ar: 'باكتة سنجل مفصلي', en: 'Casement bead, single', match: [['باكته', 'سنجل']] },
  { key: 'panel', category: 'panel', ar: 'بانل', en: 'Panel infill', match: [['بانل']] },
  // ---- complementary
  { key: 'coupler', category: 'profile', ar: 'كوبلن', en: 'Coupler', match: [['كوبلن']] },
  { key: 'fixed_sliding_joiner', category: 'profile', ar: 'تجميع ثابت مع جرار', en: 'Fixed-to-sliding joiner', match: [['تجميع', 'ثابت', 'جرار']] },
  { key: 'crp_pipe', category: 'profile', ar: 'ماسورة', en: 'Pipe profile', match: [['ماسوره']] },
  { key: 'crp_corner', category: 'profile', ar: 'كورنر', en: 'Corner profile', match: [['كورنر']], exclude: ['سلك', 'شاور'] },
  { key: 'trim_clip', category: 'profile', ar: 'برور خارجي كلبس', en: 'External clip trim', match: [['برور', 'كلبس']] },
  { key: 'trim_wide', category: 'profile', ar: 'برور عريض', en: 'Wide trim', match: [['برور', '9']] },
  { key: 'box_profile', category: 'profile', ar: 'علبة', en: 'Box profile', match: [['علبه']] },
  // ---- reinforcement
  { key: 'steel_frame', category: 'reinforcement', ar: 'حديد تسليح الحلق', en: 'Frame reinforcement' },
  { key: 'steel_sash', category: 'reinforcement', ar: 'حديد تسليح الضلفة', en: 'Sash reinforcement' },
  { key: 'steel_screen_sash', category: 'reinforcement', ar: 'حديد ضلفة السلك', en: 'Screen sash reinforcement', match: [['حديد', 'ضلفه', 'سلك']] },
  { key: 'steel_generic', category: 'reinforcement', ar: 'حديد (بالكيلو)', en: 'Generic steel (by kg)', match: [['حديد', 'بالكيلو'], ['جميع', 'الحديد']], defaultUnit: 'kg' },
  // ---- glass & IGU
  { key: 'glass_pane', category: 'glass', ar: 'لوح زجاج', en: 'Glass pane', defaultUnit: 'm2' },
  { key: 'glass_igu_ready', category: 'glass', ar: 'زجاج دبل جاهز', en: 'Ready-made double glass unit', defaultUnit: 'm2' },
  { key: 'igu_spacer', category: 'igu_component', ar: 'فاصل زجاج دبل (سبيسر)', en: 'IGU spacer', defaultUnit: 'm' },
  { key: 'igu_sealant_primary', category: 'igu_component', ar: 'مادة لاصقة أولية (بيوتيل)', en: 'IGU primary sealant', defaultUnit: 'm' },
  { key: 'igu_sealant_secondary', category: 'igu_component', ar: 'مادة لاصقة ثانوية', en: 'IGU secondary sealant', defaultUnit: 'm' },
  { key: 'igu_desiccant', category: 'igu_component', ar: 'مادة ماصة للرطوبة', en: 'IGU desiccant', defaultUnit: 'm' },
  { key: 'igu_corner_key', category: 'igu_component', ar: 'زاوية سبيسر', en: 'IGU corner key', defaultUnit: 'piece' },
  // ---- screens
  { key: 'mesh_pleated', category: 'mesh', ar: 'لفة سلك بليسيه', en: 'Pleated mesh roll', match: [['لف', 'سلك', 'بليسي']], defaultUnit: 'roll' },
  { key: 'mesh_fiber', category: 'mesh', ar: 'لفة سلك فايبر', en: 'Fibreglass mesh roll', match: [['لف', 'سلك', 'فايبر']], defaultUnit: 'roll' },
  { key: 'screen_wheel', category: 'screen', ar: 'عجلة سلك جرار', en: 'Screen sliding wheel', match: [['عجله', 'سلك', 'جرار']] },
  { key: 'screen_spline', category: 'screen', ar: 'جوان تثبيت سلك', en: 'Screen spline', match: [['جوان', 'تثبيت', 'سلك']], defaultUnit: 'm' },
  { key: 'screen_corner_assembly', category: 'screen', ar: 'تجميع سؤاس ضلفة سلك', en: 'Screen sash corner assembly', match: [['تجميع', 'سواس', 'سلك'], ['تجميع', 'سؤاس', 'سلك']] },
  { key: 'pleated_profile_kg', category: 'screen', ar: 'قطاعات ألومنيوم بليسيه', en: 'Pleated aluminium profiles', match: [['قطاعات', 'بليسي']], defaultUnit: 'kg' },
  // ---- hardware
  { key: 'sliding_lock', category: 'hardware', ar: 'سبلونة جرار', en: 'Sliding lock (espagnolette)', match: [['سبلونه', 'جرار']], exclude: ['بكالون', 'مالتي'] },
  { key: 'casement_lock', category: 'hardware', ar: 'سبلونة مفصلي', en: 'Casement espagnolette', match: [['سبلونه', 'مفصلي']], exclude: ['قالب'] },
  { key: 'tilt_turn_lock', category: 'hardware', ar: 'سبلونة مفصلي قالب', en: 'Tilt & turn espagnolette', match: [['سبلونه', 'قالب']] },
  { key: 'multilock', category: 'hardware', ar: 'سبلونة مالتي لوك', en: 'Multi-lock', match: [['مالتي', 'لوك']] },
  { key: 'sliding_handle', category: 'hardware', ar: 'مقبض جرار دفن', en: 'Sliding flush handle', match: [['مقبض', 'جرار']] },
  { key: 'door_handle', category: 'hardware', ar: 'مقبض باب (وجهين)', en: 'Door handle set', match: [['مقبض', 'سلندر'], ['مقبض', 'اشاره']] },
  { key: 'casement_handle', category: 'hardware', ar: 'مقبض مفصلي', en: 'Casement handle', match: [['مقبض', 'بارز'], ['مقبض', 'فاخر']] },
  { key: 'roller_set_double', category: 'hardware', ar: 'طقم عجل جرار دبل', en: 'Sliding roller set, double', match: [['عجل', 'جرار', 'دبل']] },
  { key: 'roller_set_single', category: 'hardware', ar: 'طقم عجل جرار سنجل', en: 'Sliding roller set, single', match: [['عجل', 'جرار', 'سنجل']] },
  { key: 'sliding_strike', category: 'hardware', ar: 'سكاك جرار', en: 'Sliding strike', match: [['سكاك', 'جرار']] },
  { key: 'casement_strike', category: 'hardware', ar: 'سكاك مفصلي', en: 'Casement strike', match: [['سكاك', 'مفصلي']], exclude: ['قالب'] },
  { key: 'hinge', category: 'hardware', ar: 'مفصلة', en: 'Hinge', match: [['مفصله']], exclude: ['سلك', 'فولدنج', 'شبلونه', 'قالب', 'ضلفه علويه', 'ضلفه سفليه', 'حلق علويه', 'حلق سفليه', 'قاعده'] },
  { key: 'tilt_turn_kit', category: 'hardware', ar: 'طقم مفصلي قلاب كامل', en: 'Tilt & turn complete kit' },
  { key: 'door_cylinder', category: 'hardware', ar: 'كالون', en: 'Lock cylinder', match: [['كالون']], exclude: ['تسكيك', 'مقبض', 'سبلونه'] },
  { key: 'folding_kit', category: 'hardware', ar: 'طقم فولدنج', en: 'Folding hardware kit', match: [['فولدنج']] },
  // ---- consumables / installation
  { key: 'fixing_screw', category: 'installation', ar: 'مسمار تركيب', en: 'Frame fixing screw', match: [['مسمار', 'تركيب']] },
  { key: 'screw_cap', category: 'consumable', ar: 'طبة مسمار', en: 'Screw cap', match: [['طبه', 'مسمار']], defaultUnit: 'pack' },
  { key: 'drain_cap', category: 'consumable', ar: 'غطاء فتحة مطر', en: 'Drainage cap', match: [['غطاء', 'مطر']], defaultUnit: 'pack' },
  { key: 'glazing_packer', category: 'consumable', ar: 'لينة زجاج', en: 'Glazing packer', match: [['لينه', 'زجاج']], defaultUnit: 'pack' },
  { key: 'silicone', category: 'consumable', ar: 'سيليكون', en: 'Silicone', match: [['سيليكون'], ['سيلكون']], exclude: ['مسدس'] },
  { key: 'foam', category: 'consumable', ar: 'فوم', en: 'PU foam', match: [['فووم'], ['فوم']], exclude: ['مسدس'] },
  { key: 'gasket', category: 'consumable', ar: 'كاوتش', en: 'Gasket', match: [['كاوتش']] },
  { key: 'machine', category: 'machine', ar: 'ماكينة/عدة (لا تستهلك)', en: 'Machine / tool (not consumed)', match: [['ماكين'], ['منشار'], ['مسدس'], ['استاند'], ['ازميل']] },
];

export const ROLE_MAP = new Map(ROLES.map((r) => [r.key, r]));

export function roleLabel(key: string | null | undefined, lang: 'ar' | 'en' = 'ar'): string {
  if (!key) return lang === 'ar' ? '— بدون دور —' : '— no role —';
  const r = ROLE_MAP.get(key);
  return r ? (lang === 'ar' ? r.ar : r.en) : key;
}

/**
 * Suggest a role from a product name (and optional system family context).
 * Returns null when nothing matches. Never authoritative.
 */
export function suggestRole(name: string, ctx: { systemFamily?: string | null } = {}): RoleDef | null {
  const k = matchKey(name);
  const famHint = ctx.systemFamily === 'sliding' ? 'جرار' : ctx.systemFamily === 'casement' ? 'مفصلي' : '';
  const k2 = famHint && !k.includes(matchKey(famHint)) ? k + matchKey(famHint) : k;
  for (const r of ROLES) {
    if (!r.match) continue;
    if (r.exclude?.some((x) => k.includes(matchKey(x)))) continue;
    const hit = r.match.some((group) => group.every((kw) => k2.includes(matchKey(kw))));
    if (hit) return r;
  }
  return null;
}
