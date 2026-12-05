// Recipe *templates* per opening family. They define structure (which pieces,
// how dimensions relate) but every manufacturer-specific number is a parameter
// whose value starts as null. A null parameter blocks the affected component
// until the owner enters a verified value or an explicitly labelled assumption.
// `suggested` values are generic hints for provisional estimating only and are
// never applied automatically.
import { add, ceil, div, gt, lit, mul, p, sub, v } from './dsl';
import type { Expr, OpeningFamily, Recipe, RecipeComponent, RecipeParam } from './types';

type P = Omit<RecipeParam, 'value' | 'source' | 'evidence'>;
const prm = (name: string, labelAr: string, labelEn: string, unit: RecipeParam['unit'], suggested: number | null, helpAr?: string): P => ({ name, labelAr, labelEn, unit, suggested, helpAr });

const comp = (c: RecipeComponent): RecipeComponent => c;
const W = v('W');
const H = v('H');

const COMMON_INSTALL: P[] = [
  prm('screw_spacing_mm', 'المسافة بين مسامير التركيب', 'Fixing screw spacing', 'mm', 500),
  prm('silicone_per_m', 'خرطوشة سيليكون لكل متر محيط', 'Silicone cartridges per metre of perimeter', 'per_m', 0.15),
  prm('foam_per_m', 'علبة فوم لكل متر محيط', 'Foam cans per metre of perimeter', 'per_m', 0.1),
  prm('packers_per_pane', 'لينة زجاج لكل لوح', 'Glazing packers per pane', 'count', 6),
  prm('drain_caps_per_opening', 'غطاء فتحة مطر لكل فتحة', 'Drainage caps per opening', 'count', 2),
];

const installComponents = (glassPanesExpr: Expr): RecipeComponent[] => [
  comp({ id: 'fix_screws', role: 'fixing_screw', kind: 'consumable', labelAr: 'مسامير تركيب', labelEn: 'Fixing screws', count: ceil(div(v('perimeter_mm'), p('screw_spacing_mm'))) }),
  comp({ id: 'screw_caps', role: 'screw_cap', kind: 'consumable', labelAr: 'طبة مسمار', labelEn: 'Screw caps', count: ceil(div(v('perimeter_mm'), p('screw_spacing_mm'))) }),
  comp({ id: 'silicone', role: 'silicone', kind: 'consumable', labelAr: 'سيليكون', labelEn: 'Silicone', count: mul(div(v('perimeter_mm'), lit(1000)), p('silicone_per_m')) }),
  comp({ id: 'foam', role: 'foam', kind: 'consumable', labelAr: 'فوم', labelEn: 'Foam', count: mul(div(v('perimeter_mm'), lit(1000)), p('foam_per_m')) }),
  comp({ id: 'packers', role: 'glazing_packer', kind: 'consumable', labelAr: 'لينة زجاج', labelEn: 'Glazing packers', count: mul(glassPanesExpr, p('packers_per_pane')) }),
  comp({ id: 'drain_caps', role: 'drain_cap', kind: 'consumable', labelAr: 'غطاء فتحة مطر', labelEn: 'Drainage caps', count: p('drain_caps_per_opening') }),
];

export interface RecipeTemplate {
  key: string;
  family: OpeningFamily;
  nameAr: string;
  nameEn: string;
  productionAllowed: boolean;
  params: P[];
  derived: Recipe['derived'];
  components: RecipeComponent[];
  requires: string[];
  notesAr: string;
}

// ------------------------------------------------------------------ sliding
const sliding: RecipeTemplate = {
  key: 'sliding.generic',
  family: 'sliding',
  nameAr: 'جرار — ضلف زجاج + ضلف سلك (قالب عام)',
  nameEn: 'Sliding — glass leaves + screen leaves (generic template)',
  productionAllowed: true,
  requires: ['W', 'H', 'glass_leaves'],
  notesAr: 'يحسب الحلق والضلف والباكتة والطبة والسكينة والحديد والزجاج والسلك والإكسسوارات. كل الخصومات يجب أن تؤخذ من كتالوج الشركة المصنعة أو قياس المصنع.',
  params: [
    prm('weld_allowance_mm', 'سماحية اللحام لكل طرف', 'Weld allowance per end', 'mm', 3, 'تضاف لطول القطعة من كل طرف (قص 45°).'),
    prm('frame_leaf_w_deduction_mm', 'خصم عرض الضلف من عرض الحلق (إجمالي)', 'Frame-to-leaves width deduction (total)', 'mm', 60),
    prm('frame_leaf_h_deduction_mm', 'خصم ارتفاع الضلفة من ارتفاع الحلق', 'Frame-to-leaf height deduction', 'mm', 60),
    prm('interlock_overlap_mm', 'تداخل الضلف عند الطبة والسكينة', 'Leaf overlap at interlock', 'mm', 40),
    prm('glass_w_deduction_mm', 'خصم عرض الزجاج من عرض الضلفة', 'Sash-to-glass width deduction', 'mm', 100),
    prm('glass_h_deduction_mm', 'خصم ارتفاع الزجاج من ارتفاع الضلفة', 'Sash-to-glass height deduction', 'mm', 100),
    prm('bead_allowance_mm', 'زيادة طول الباكتة عن مقاس الزجاج', 'Bead length allowance over glass size', 'mm', 20),
    prm('interlock_pieces_per_meeting', 'عدد قطع الطبة والسكينة لكل تقابل', 'Interlock pieces per meeting stile', 'count', 2),
    prm('steel_deduction_mm', 'خصم طول الحديد عن طول القطاع', 'Steel shorter than profile by', 'mm', 100),
    prm('steel_frame_pieces', 'عدد قطع حديد الحلق', 'Frame steel pieces per opening', 'count', 4),
    prm('steel_sash_pieces', 'عدد قطع حديد لكل ضلفة زجاج', 'Steel pieces per glass leaf', 'count', 4),
    prm('steel_screen_pieces', 'عدد قطع حديد لكل ضلفة سلك', 'Steel pieces per screen leaf', 'count', 0),
    prm('screen_w_extra_mm', 'فرق عرض ضلفة السلك عن ضلفة الزجاج', 'Screen leaf width difference', 'mm', 0),
    prm('screen_h_extra_mm', 'فرق ارتفاع ضلفة السلك عن ضلفة الزجاج', 'Screen leaf height difference', 'mm', 0),
    prm('mesh_margin_mm', 'زيادة قص السلك لكل اتجاه', 'Mesh cutting margin per dimension', 'mm', 40),
    prm('rails_per_opening', 'عدد التراك الألومنيوم لكل فتحة', 'Aluminium rails per opening', 'count', 1),
    prm('rail_deduction_mm', 'خصم طول التراك عن عرض الفتحة', 'Rail shorter than opening width by', 'mm', 100),
    prm('locks_per_glass_leaf', 'سبلونة لكل ضلفة زجاج', 'Locks per glass leaf', 'count', 1),
    prm('handles_per_glass_leaf', 'مقبض لكل ضلفة زجاج', 'Handles per glass leaf', 'count', 1),
    prm('roller_sets_per_glass_leaf', 'طقم عجل لكل ضلفة زجاج', 'Roller sets per glass leaf', 'count', 0.5, 'الطقم في قائمة أكسا = 4 عجلات؛ راجع عدد العجل لكل ضلفة وحمولة الطقم.'),
    prm('strikes_per_lock', 'سكاك لكل سبلونة', 'Strikes per lock', 'count', 1),
    prm('screen_wheels_per_leaf', 'عجلة سلك لكل ضلفة سلك', 'Screen wheels per screen leaf', 'count', 4),
    prm('screen_corners_per_leaf', 'تجميع سؤاس لكل ضلفة سلك', 'Screen corner assemblies per leaf', 'count', 4),
    ...COMMON_INSTALL,
  ],
  derived: [
    { name: 'leaf_w', labelAr: 'عرض ضلفة الزجاج', expr: div(add(sub(W, p('frame_leaf_w_deduction_mm')), mul(sub(v('glass_leaves'), lit(1)), p('interlock_overlap_mm'))), v('glass_leaves')) },
    { name: 'leaf_h', labelAr: 'ارتفاع ضلفة الزجاج', expr: sub(H, p('frame_leaf_h_deduction_mm')) },
    { name: 'glass_w', labelAr: 'عرض الزجاج', expr: sub(v('leaf_w'), p('glass_w_deduction_mm')) },
    { name: 'glass_h', labelAr: 'ارتفاع الزجاج', expr: sub(v('leaf_h'), p('glass_h_deduction_mm')) },
    { name: 'screen_w', labelAr: 'عرض ضلفة السلك', expr: add(v('leaf_w'), p('screen_w_extra_mm')) },
    { name: 'screen_h', labelAr: 'ارتفاع ضلفة السلك', expr: add(v('leaf_h'), p('screen_h_extra_mm')) },
  ],
  components: [
    comp({ id: 'frame_h', role: 'frame_sliding_3track', kind: 'profile', labelAr: 'حلق — أفقي', labelEn: 'Frame — horizontal', count: lit(2), lengthMm: add(W, mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'frame_v', role: 'frame_sliding_3track', kind: 'profile', labelAr: 'حلق — رأسي', labelEn: 'Frame — vertical', count: lit(2), lengthMm: add(H, mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'sash_h', role: 'sash_sliding_large', kind: 'profile', labelAr: 'ضلفة زجاج — أفقي', labelEn: 'Glass sash — horizontal', count: mul(lit(2), v('glass_leaves')), lengthMm: add(v('leaf_w'), mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'sash_v', role: 'sash_sliding_large', kind: 'profile', labelAr: 'ضلفة زجاج — رأسي', labelEn: 'Glass sash — vertical', count: mul(lit(2), v('glass_leaves')), lengthMm: add(v('leaf_h'), mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'bead_h', role: 'bead_sliding_double', kind: 'profile', labelAr: 'باكتة — أفقي', labelEn: 'Bead — horizontal', count: mul(lit(2), v('glass_leaves')), lengthMm: add(v('glass_w'), p('bead_allowance_mm')), cutAngle: 'MITER_45' }),
    comp({ id: 'bead_v', role: 'bead_sliding_double', kind: 'profile', labelAr: 'باكتة — رأسي', labelEn: 'Bead — vertical', count: mul(lit(2), v('glass_leaves')), lengthMm: add(v('glass_h'), p('bead_allowance_mm')), cutAngle: 'MITER_45' }),
    comp({ id: 'interlock', role: 'interlock_sliding', kind: 'profile', labelAr: 'طبة + سكينة', labelEn: 'Interlock', count: mul(sub(v('glass_leaves'), lit(1)), p('interlock_pieces_per_meeting')), lengthMm: v('leaf_h'), cutAngle: 'SQUARE_90', condition: gt(v('glass_leaves'), lit(1)) }),
    comp({ id: 'screen_h_pc', role: 'screen_sash_large', kind: 'profile', labelAr: 'ضلفة سلك — أفقي', labelEn: 'Screen sash — horizontal', count: mul(lit(2), v('screen_leaves')), lengthMm: add(v('screen_w'), mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45', condition: gt(v('screen_leaves'), lit(0)) }),
    comp({ id: 'screen_v_pc', role: 'screen_sash_large', kind: 'profile', labelAr: 'ضلفة سلك — رأسي', labelEn: 'Screen sash — vertical', count: mul(lit(2), v('screen_leaves')), lengthMm: add(v('screen_h'), mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45', condition: gt(v('screen_leaves'), lit(0)) }),
    comp({ id: 'rail', role: 'aluminum_rail', kind: 'profile', labelAr: 'تراك ألومنيوم', labelEn: 'Aluminium rail', count: p('rails_per_opening'), lengthMm: sub(W, p('rail_deduction_mm')), cutAngle: 'SQUARE_90', condition: gt(p('rails_per_opening'), lit(0)) }),
    comp({ id: 'steel_frame', role: 'steel_frame', kind: 'reinforcement', labelAr: 'حديد الحلق', labelEn: 'Frame steel', count: p('steel_frame_pieces'), lengthMm: sub(div(add(W, H), lit(2)), p('steel_deduction_mm')), cutAngle: 'SQUARE_90', condition: gt(p('steel_frame_pieces'), lit(0)) }),
    comp({ id: 'steel_sash', role: 'steel_sash', kind: 'reinforcement', labelAr: 'حديد الضلف', labelEn: 'Sash steel', count: mul(v('glass_leaves'), p('steel_sash_pieces')), lengthMm: sub(div(add(v('leaf_w'), v('leaf_h')), lit(2)), p('steel_deduction_mm')), cutAngle: 'SQUARE_90', condition: gt(p('steel_sash_pieces'), lit(0)) }),
    comp({ id: 'steel_screen', role: 'steel_screen_sash', kind: 'reinforcement', labelAr: 'حديد ضلفة السلك', labelEn: 'Screen sash steel', count: mul(v('screen_leaves'), p('steel_screen_pieces')), lengthMm: sub(div(add(v('screen_w'), v('screen_h')), lit(2)), p('steel_deduction_mm')), cutAngle: 'SQUARE_90', condition: gt(mul(v('screen_leaves'), p('steel_screen_pieces')), lit(0)) }),
    comp({ id: 'glass', role: 'glass_pane', kind: 'glass', labelAr: 'زجاج الضلف', labelEn: 'Leaf glass', count: v('glass_leaves'), widthMm: v('glass_w'), heightMm: v('glass_h') }),
    comp({ id: 'mesh', role: 'mesh_fiber', kind: 'mesh', labelAr: 'سلك ضلفة السلك', labelEn: 'Screen mesh', count: v('screen_leaves'), widthMm: add(v('screen_w'), p('mesh_margin_mm')), heightMm: add(v('screen_h'), p('mesh_margin_mm')), condition: gt(v('screen_leaves'), lit(0)) }),
    comp({ id: 'locks', role: 'sliding_lock', kind: 'hardware', labelAr: 'سبلونة جرار', labelEn: 'Sliding lock', count: mul(v('glass_leaves'), p('locks_per_glass_leaf')) }),
    comp({ id: 'handles', role: 'sliding_handle', kind: 'hardware', labelAr: 'مقبض جرار', labelEn: 'Sliding handle', count: mul(v('glass_leaves'), p('handles_per_glass_leaf')) }),
    comp({ id: 'rollers', role: 'roller_set_single', kind: 'hardware', labelAr: 'طقم عجل جرار', labelEn: 'Roller set', count: mul(v('glass_leaves'), p('roller_sets_per_glass_leaf')) }),
    comp({ id: 'strikes', role: 'sliding_strike', kind: 'hardware', labelAr: 'سكاك جرار', labelEn: 'Sliding strike', count: mul(v('glass_leaves'), p('locks_per_glass_leaf'), p('strikes_per_lock')) }),
    comp({ id: 'screen_wheels', role: 'screen_wheel', kind: 'hardware', labelAr: 'عجلة سلك', labelEn: 'Screen wheels', count: mul(v('screen_leaves'), p('screen_wheels_per_leaf')), condition: gt(v('screen_leaves'), lit(0)) }),
    comp({ id: 'screen_corners', role: 'screen_corner_assembly', kind: 'hardware', labelAr: 'تجميع سؤاس ضلفة سلك', labelEn: 'Screen corner assemblies', count: mul(v('screen_leaves'), p('screen_corners_per_leaf')), condition: gt(v('screen_leaves'), lit(0)) }),
    comp({ id: 'spline', role: 'screen_spline', kind: 'consumable', labelAr: 'جوان تثبيت سلك (متر)', labelEn: 'Screen spline (m)', quantityUnit: 'm', count: mul(v('screen_leaves'), div(mul(lit(2), add(v('screen_w'), v('screen_h'))), lit(1000))), condition: gt(v('screen_leaves'), lit(0)) }),
    ...installComponents(mul(v('glass_leaves'), v('glass_layers'))),
  ],
};

// ------------------------------------------------------------------ casement (window, n leaves, inward/outward)
const casement: RecipeTemplate = {
  key: 'casement.generic',
  family: 'casement',
  nameAr: 'مفصلي — ضلفة أو أكثر (قالب عام)',
  nameEn: 'Casement — one or more leaves (generic template)',
  productionAllowed: true,
  requires: ['W', 'H', 'glass_leaves'],
  notesAr: 'الحلق + ضلف الشباك المفصلي + بوكلير/سقاس بين الضلف + الباكتة + المفصلات والسبلونات.',
  params: [
    prm('weld_allowance_mm', 'سماحية اللحام لكل طرف', 'Weld allowance per end', 'mm', 3),
    prm('frame_leaf_w_deduction_mm', 'خصم عرض الضلف من عرض الحلق (إجمالي)', 'Frame-to-leaves width deduction (total)', 'mm', 40),
    prm('frame_leaf_h_deduction_mm', 'خصم ارتفاع الضلفة من ارتفاع الحلق', 'Frame-to-leaf height deduction', 'mm', 40),
    prm('mullion_deduction_mm', 'خصم عرض السقاس/البوكلير بين الضلف', 'Width taken by each mullion/bouclier', 'mm', 40),
    prm('mullion_length_deduction_mm', 'خصم طول السقاس عن ارتفاع الحلق', 'Mullion shorter than frame height by', 'mm', 100),
    prm('glass_w_deduction_mm', 'خصم عرض الزجاج من عرض الضلفة', 'Sash-to-glass width deduction', 'mm', 110),
    prm('glass_h_deduction_mm', 'خصم ارتفاع الزجاج من ارتفاع الضلفة', 'Sash-to-glass height deduction', 'mm', 110),
    prm('bead_allowance_mm', 'زيادة طول الباكتة عن مقاس الزجاج', 'Bead length allowance', 'mm', 20),
    prm('steel_deduction_mm', 'خصم طول الحديد', 'Steel shorter than profile by', 'mm', 100),
    prm('steel_frame_pieces', 'عدد قطع حديد الحلق', 'Frame steel pieces', 'count', 4),
    prm('steel_sash_pieces', 'عدد قطع حديد لكل ضلفة', 'Steel pieces per leaf', 'count', 4),
    prm('hinges_per_leaf', 'مفصلة لكل ضلفة', 'Hinges per leaf', 'count', 2),
    prm('locks_per_leaf', 'سبلونة لكل ضلفة', 'Espagnolettes per leaf', 'count', 1),
    prm('handles_per_leaf', 'مقبض لكل ضلفة', 'Handles per leaf', 'count', 1),
    prm('strikes_per_leaf', 'سكاك لكل ضلفة', 'Strikes per leaf', 'count', 2),
    ...COMMON_INSTALL,
  ],
  derived: [
    { name: 'leaf_w', labelAr: 'عرض الضلفة', expr: div(sub(W, p('frame_leaf_w_deduction_mm'), mul(sub(v('glass_leaves'), lit(1)), p('mullion_deduction_mm'))), v('glass_leaves')) },
    { name: 'leaf_h', labelAr: 'ارتفاع الضلفة', expr: sub(H, p('frame_leaf_h_deduction_mm')) },
    { name: 'glass_w', labelAr: 'عرض الزجاج', expr: sub(v('leaf_w'), p('glass_w_deduction_mm')) },
    { name: 'glass_h', labelAr: 'ارتفاع الزجاج', expr: sub(v('leaf_h'), p('glass_h_deduction_mm')) },
  ],
  components: [
    comp({ id: 'frame_h', role: 'frame_casement', kind: 'profile', labelAr: 'حلق — أفقي', labelEn: 'Frame — horizontal', count: lit(2), lengthMm: add(W, mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'frame_v', role: 'frame_casement', kind: 'profile', labelAr: 'حلق — رأسي', labelEn: 'Frame — vertical', count: lit(2), lengthMm: add(H, mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'mullion', role: 'mullion_casement', kind: 'profile', labelAr: 'سقاس', labelEn: 'Mullion', count: sub(v('glass_leaves'), lit(1)), lengthMm: sub(H, p('mullion_length_deduction_mm')), cutAngle: 'SQUARE_90', condition: gt(v('glass_leaves'), lit(1)) }),
    comp({ id: 'sash_h', role: 'sash_casement_window', kind: 'profile', labelAr: 'ضلفة — أفقي', labelEn: 'Sash — horizontal', count: mul(lit(2), v('glass_leaves')), lengthMm: add(v('leaf_w'), mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'sash_v', role: 'sash_casement_window', kind: 'profile', labelAr: 'ضلفة — رأسي', labelEn: 'Sash — vertical', count: mul(lit(2), v('glass_leaves')), lengthMm: add(v('leaf_h'), mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'bead_h', role: 'bead_casement_double', kind: 'profile', labelAr: 'باكتة — أفقي', labelEn: 'Bead — horizontal', count: mul(lit(2), v('glass_leaves')), lengthMm: add(v('glass_w'), p('bead_allowance_mm')), cutAngle: 'MITER_45' }),
    comp({ id: 'bead_v', role: 'bead_casement_double', kind: 'profile', labelAr: 'باكتة — رأسي', labelEn: 'Bead — vertical', count: mul(lit(2), v('glass_leaves')), lengthMm: add(v('glass_h'), p('bead_allowance_mm')), cutAngle: 'MITER_45' }),
    comp({ id: 'steel_frame', role: 'steel_frame', kind: 'reinforcement', labelAr: 'حديد الحلق', labelEn: 'Frame steel', count: p('steel_frame_pieces'), lengthMm: sub(div(add(W, H), lit(2)), p('steel_deduction_mm')), cutAngle: 'SQUARE_90', condition: gt(p('steel_frame_pieces'), lit(0)) }),
    comp({ id: 'steel_sash', role: 'steel_sash', kind: 'reinforcement', labelAr: 'حديد الضلف', labelEn: 'Sash steel', count: mul(v('glass_leaves'), p('steel_sash_pieces')), lengthMm: sub(div(add(v('leaf_w'), v('leaf_h')), lit(2)), p('steel_deduction_mm')), cutAngle: 'SQUARE_90', condition: gt(p('steel_sash_pieces'), lit(0)) }),
    comp({ id: 'glass', role: 'glass_pane', kind: 'glass', labelAr: 'زجاج', labelEn: 'Glass', count: v('glass_leaves'), widthMm: v('glass_w'), heightMm: v('glass_h') }),
    comp({ id: 'hinges', role: 'hinge', kind: 'hardware', labelAr: 'مفصلات', labelEn: 'Hinges', count: mul(v('glass_leaves'), p('hinges_per_leaf')) }),
    comp({ id: 'locks', role: 'casement_lock', kind: 'hardware', labelAr: 'سبلونة مفصلي', labelEn: 'Espagnolette', count: mul(v('glass_leaves'), p('locks_per_leaf')) }),
    comp({ id: 'handles', role: 'casement_handle', kind: 'hardware', labelAr: 'مقبض', labelEn: 'Handle', count: mul(v('glass_leaves'), p('handles_per_leaf')) }),
    comp({ id: 'strikes', role: 'casement_strike', kind: 'hardware', labelAr: 'سكاك مفصلي', labelEn: 'Strikes', count: mul(v('glass_leaves'), p('strikes_per_leaf')) }),
    ...installComponents(mul(v('glass_leaves'), v('glass_layers'))),
  ],
};

// ------------------------------------------------------------------ fixed
const fixed: RecipeTemplate = {
  key: 'fixed.generic',
  family: 'fixed',
  nameAr: 'ثابت — زجاج بدون ضلف (قالب عام)',
  nameEn: 'Fixed light (generic template)',
  productionAllowed: true,
  requires: ['W', 'H'],
  notesAr: 'حلق + باكتة + زجاج. لا يضاف إكسسوار حركة ولا سلك.',
  params: [
    prm('weld_allowance_mm', 'سماحية اللحام لكل طرف', 'Weld allowance per end', 'mm', 3),
    prm('glass_w_deduction_mm', 'خصم عرض الزجاج من عرض الحلق', 'Frame-to-glass width deduction', 'mm', 100),
    prm('glass_h_deduction_mm', 'خصم ارتفاع الزجاج من ارتفاع الحلق', 'Frame-to-glass height deduction', 'mm', 100),
    prm('bead_allowance_mm', 'زيادة طول الباكتة', 'Bead length allowance', 'mm', 20),
    prm('steel_deduction_mm', 'خصم طول الحديد', 'Steel shorter than profile by', 'mm', 100),
    prm('steel_frame_pieces', 'عدد قطع حديد الحلق', 'Frame steel pieces', 'count', 4),
    ...COMMON_INSTALL,
  ],
  derived: [
    { name: 'glass_w', labelAr: 'عرض الزجاج', expr: sub(W, p('glass_w_deduction_mm')) },
    { name: 'glass_h', labelAr: 'ارتفاع الزجاج', expr: sub(H, p('glass_h_deduction_mm')) },
  ],
  components: [
    comp({ id: 'frame_h', role: 'frame_casement', kind: 'profile', labelAr: 'حلق — أفقي', labelEn: 'Frame — horizontal', count: lit(2), lengthMm: add(W, mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'frame_v', role: 'frame_casement', kind: 'profile', labelAr: 'حلق — رأسي', labelEn: 'Frame — vertical', count: lit(2), lengthMm: add(H, mul(lit(2), p('weld_allowance_mm'))), cutAngle: 'MITER_45' }),
    comp({ id: 'bead_h', role: 'bead_casement_double', kind: 'profile', labelAr: 'باكتة — أفقي', labelEn: 'Bead — horizontal', count: lit(2), lengthMm: add(v('glass_w'), p('bead_allowance_mm')), cutAngle: 'MITER_45' }),
    comp({ id: 'bead_v', role: 'bead_casement_double', kind: 'profile', labelAr: 'باكتة — رأسي', labelEn: 'Bead — vertical', count: lit(2), lengthMm: add(v('glass_h'), p('bead_allowance_mm')), cutAngle: 'MITER_45' }),
    comp({ id: 'steel_frame', role: 'steel_frame', kind: 'reinforcement', labelAr: 'حديد الحلق', labelEn: 'Frame steel', count: p('steel_frame_pieces'), lengthMm: sub(div(add(W, H), lit(2)), p('steel_deduction_mm')), cutAngle: 'SQUARE_90', condition: gt(p('steel_frame_pieces'), lit(0)) }),
    comp({ id: 'glass', role: 'glass_pane', kind: 'glass', labelAr: 'زجاج', labelEn: 'Glass', count: lit(1), widthMm: v('glass_w'), heightMm: v('glass_h') }),
    ...installComponents(v('glass_layers')),
  ],
};

// ------------------------------------------------------------------ tilt & turn (kit priced once per leaf)
const tiltTurn: RecipeTemplate = {
  ...casement,
  key: 'tilt_turn.generic',
  family: 'tilt_turn',
  nameAr: 'مفصلي قلاب (Tilt & Turn) — طقم كامل (قالب عام)',
  nameEn: 'Tilt & Turn — complete kit (generic template)',
  notesAr: 'طقم القلاب يحسب مرة واحدة لكل ضلفة ولا تضاف مكوناته (سبلونة/مفصلات/سكاك) منفصلة لتجنب الازدواج.',
  params: [...casement.params.filter((x) => !['hinges_per_leaf', 'locks_per_leaf', 'strikes_per_leaf'].includes(x.name)), prm('kits_per_leaf', 'طقم قلاب لكل ضلفة', 'Tilt & turn kits per leaf', 'count', 1)],
  components: [
    ...casement.components.filter((c) => !['hinges', 'locks', 'strikes'].includes(c.id)),
    comp({ id: 'tt_kit', role: 'tilt_turn_kit', kind: 'hardware', labelAr: 'طقم مفصلي قلاب', labelEn: 'Tilt & turn kit', count: mul(v('glass_leaves'), p('kits_per_leaf')) }),
  ],
};

// ------------------------------------------------------------------ door (hinged)
const door: RecipeTemplate = {
  ...casement,
  key: 'door.generic',
  family: 'door',
  nameAr: 'باب مفصلي (قالب عام)',
  nameEn: 'Hinged door (generic template)',
  notesAr: 'ضلفة باب + كالون + مقبض وجهين + مفصلات. العتبة والبانل تضاف حسب كتالوج النظام.',
  params: [
    ...casement.params.filter((x) => !['locks_per_leaf', 'handles_per_leaf', 'strikes_per_leaf'].includes(x.name)),
    prm('cylinders_per_door', 'كالون لكل باب', 'Cylinders per door', 'count', 1),
    prm('door_handles_per_door', 'مقبض باب لكل باب', 'Door handle sets per door', 'count', 1),
  ],
  components: [
    ...casement.components
      .filter((c) => !['locks', 'handles', 'strikes'].includes(c.id))
      .map((c) => (c.role === 'sash_casement_window' ? { ...c, role: 'sash_door_in' } : c)),
    comp({ id: 'cylinder', role: 'door_cylinder', kind: 'hardware', labelAr: 'كالون', labelEn: 'Cylinder', count: p('cylinders_per_door') }),
    comp({ id: 'door_handle', role: 'door_handle', kind: 'hardware', labelAr: 'مقبض باب', labelEn: 'Door handle', count: p('door_handles_per_door') }),
  ],
};

// ------------------------------------------------------------------ Banda (draft — needs factory drawings)
const banda: RecipeTemplate = {
  ...casement,
  key: 'banda.draft',
  family: 'banda',
  nameAr: 'بندة — مسودة (تحتاج رسومات المصنع)',
  nameEn: 'Banda — draft (requires factory drawings)',
  productionAllowed: false,
  notesAr: 'ضلفة زجاج صغيرة داخل التجميعة مع سلك ثابت خلفها. الترتيب والمقاسات والخصومات غير معتمدة حتى استلام رسومات المصنع وقياس عينة. لا يسمح بإخراج قائمة قص للتصنيع.',
  params: [...casement.params, prm('banda_leaf_w_mm', 'عرض ضلفة البندة', 'Banda leaf width', 'mm', null), prm('banda_leaf_h_mm', 'ارتفاع ضلفة البندة', 'Banda leaf height', 'mm', null)],
  components: [
    ...casement.components,
    comp({ id: 'banda_sash_h', role: 'sash_casement_window', kind: 'profile', labelAr: 'ضلفة البندة — أفقي', labelEn: 'Banda sash — horizontal', count: lit(2), lengthMm: p('banda_leaf_w_mm'), cutAngle: 'MITER_45' }),
    comp({ id: 'banda_sash_v', role: 'sash_casement_window', kind: 'profile', labelAr: 'ضلفة البندة — رأسي', labelEn: 'Banda sash — vertical', count: lit(2), lengthMm: p('banda_leaf_h_mm'), cutAngle: 'MITER_45' }),
    comp({ id: 'banda_mesh', role: 'mesh_fiber', kind: 'mesh', labelAr: 'سلك ثابت خلف البندة', labelEn: 'Fixed mesh behind banda', count: lit(1), widthMm: p('banda_leaf_w_mm'), heightMm: p('banda_leaf_h_mm') }),
  ],
};

// ------------------------------------------------------------------ folding (draft)
const folding: RecipeTemplate = {
  key: 'folding.draft',
  family: 'folding',
  nameAr: 'فولدنج — مسودة (تحتاج كتالوج النظام)',
  nameEn: 'Folding — draft (requires system catalogue)',
  productionAllowed: false,
  requires: ['W', 'H', 'glass_leaves'],
  notesAr: 'يحتاج طقم التراك والعربات والمفصلات المعتمد من المورد قبل التفعيل.',
  params: [prm('folding_kits_per_opening', 'طقم فولدنج لكل فتحة', 'Folding kits per opening', 'count', null)],
  derived: [],
  components: [comp({ id: 'folding_kit', role: 'folding_kit', kind: 'hardware', labelAr: 'طقم فولدنج', labelEn: 'Folding kit', count: p('folding_kits_per_opening') })],
};

export const RECIPE_TEMPLATES: RecipeTemplate[] = [sliding, casement, fixed, tiltTurn, door, banda, folding];

export function templateForFamily(f: OpeningFamily): RecipeTemplate | undefined {
  return RECIPE_TEMPLATES.find((t) => t.family === f);
}

/** Instantiate a template into a recipe for a system. All parameter values start as null. */
export function instantiateTemplate(t: RecipeTemplate, args: { id: string; systemId: string | null; key: string; status: Recipe['status']; now: string; nameSuffix?: string }): Recipe {
  return {
    id: args.id,
    key: args.key,
    systemId: args.systemId,
    family: t.family,
    nameAr: t.nameAr + (args.nameSuffix ? ` — ${args.nameSuffix}` : ''),
    nameEn: t.nameEn + (args.nameSuffix ? ` — ${args.nameSuffix}` : ''),
    version: 1,
    status: args.status,
    params: t.params.map((x) => ({ ...x, value: null, source: null, evidence: null })),
    derived: structuredClone(t.derived),
    components: structuredClone(t.components),
    requires: [...t.requires],
    source: null,
    reviewer: null,
    notes: t.notesAr,
    parentId: null,
    productionAllowed: t.productionAllowed,
    createdAt: args.now,
    updatedAt: args.now,
  };
}
