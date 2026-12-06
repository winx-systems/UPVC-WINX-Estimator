// Core domain types. Units: geometry in millimetres, money as decimal strings.
import type { DecStr } from './money';

export type Id = string;

export type TechStatus = 'DRAFT' | 'ESTIMATE_ONLY' | 'VERIFIED' | 'RETIRED';
export type PriceStatus = 'PENDING_REVIEW' | 'APPROVED' | 'ARCHIVED';
export type SourceKind = 'OWNER_INPUT' | 'SUPPLIER_PRICE_LIST' | 'MANUFACTURER_TECHNICAL_DOCUMENT' | 'FACTORY_MEASUREMENT' | 'ESTIMATE_ASSUMPTION';
export type BrandStatus = 'PLACEHOLDER' | 'ACTIVE' | 'ARCHIVED';

export type MaterialCategory =
  | 'profile'
  | 'reinforcement'
  | 'glass'
  | 'igu_component'
  | 'screen'
  | 'mesh'
  | 'hardware'
  | 'consumable'
  | 'installation'
  | 'panel'
  | 'machine'
  | 'other';

export const MATERIAL_CATEGORIES: MaterialCategory[] = ['profile', 'reinforcement', 'glass', 'igu_component', 'screen', 'mesh', 'hardware', 'consumable', 'installation', 'panel', 'machine', 'other'];

/** Sale/price units. `unknown` blocks costing until confirmed by the owner. */
export type Unit = 'bar' | 'm' | 'm2' | 'kg' | 'piece' | 'set' | 'pack' | 'roll' | 'unknown';
export const UNITS: Unit[] = ['bar', 'm', 'm2', 'kg', 'piece', 'set', 'pack', 'roll', 'unknown'];

export type StockLengthStatus = 'confirmed' | 'stated_in_document' | 'inferred_from_price_ratio' | 'unknown';

export interface Brand {
  id: Id;
  nameAr: string;
  nameEn: string;
  aliases: string[];
  status: BrandStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: Id;
  nameAr: string;
  nameEn: string;
  aliases: string[];
  contact: string;
  notes: string;
  defaultDiscountPct: DecStr | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ColorGroup {
  id: Id; // stable key, e.g. "white_beige"
  nameAr: string;
  nameEn: string;
  aliases: string[];
}

export type OpeningFamily = 'fixed' | 'sliding' | 'casement' | 'tilt' | 'tilt_turn' | 'door' | 'folding' | 'banda' | 'mixed';
export const OPENING_FAMILIES: OpeningFamily[] = ['sliding', 'casement', 'fixed', 'tilt', 'tilt_turn', 'door', 'folding', 'banda', 'mixed'];

export type SystemFamily = 'sliding' | 'casement' | 'complementary' | 'door' | 'folding' | 'mixed' | 'other';

export interface ProfileSystem {
  id: Id;
  brandId: Id;
  nameAr: string;
  nameEn: string;
  family: SystemFamily;
  series: string;
  frameDepthMm: number | null;
  chambers: number | null;
  status: TechStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SourceRef {
  documentId?: Id | null;
  page?: number | null;
  row?: number | null;
  note?: string | null;
}

export interface Material {
  id: Id;
  sku: string; // internal stable SKU
  code: string | null; // normalized manufacturer/supplier code candidate
  codeRaw: string | null;
  brandId: Id | null;
  systemId: Id | null;
  supplierId: Id | null;
  nameAr: string;
  nameEn: string;
  category: MaterialCategory;
  role: string | null;
  colorGroup: Id | null; // null = colour independent
  saleUnit: Unit;
  packSize: number | null; // units per pack when saleUnit = pack (e.g. 1000)
  stockLengthMm: number | null;
  stockLengthStatus: StockLengthStatus;
  kgPerM: DecStr | null;
  thicknessMm: number | null;
  rollWidthMm: number | null;
  rollLengthMm: number | null;
  discountEligible: boolean | null; // null = unknown
  status: TechStatus;
  archived: boolean;
  attrs: Record<string, unknown>;
  source: SourceRef | null;
  notes: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PriceRecord {
  id: Id;
  materialId: Id;
  priceListId: Id | null;
  unit: Unit; // what `price` is per
  price: DecStr;
  referencePricePerM: DecStr | null; // printed per-metre reference (profiles)
  currency: string;
  taxIncluded: boolean | null;
  effectiveDate: string; // YYYY-MM-DD
  status: PriceStatus;
  source: SourceKind;
  sourceRef: SourceRef | null;
  note: string;
  supersedesId: Id | null;
  createdAt: string;
}

export interface PriceList {
  id: Id;
  supplierId: Id | null;
  documentId: Id | null;
  importBatchId: Id | null;
  effectiveDate: string;
  currency: string;
  status: PriceStatus;
  title: string;
  createdAt: string;
}

export interface DocumentRecord {
  id: Id;
  originalFilename: string;
  sha256: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'PRICE_LIST' | 'TECHNICAL' | 'HARDWARE' | 'REINFORCEMENT' | 'GLASS' | 'MIXED' | 'SCHEDULE' | 'OTHER';
  supplierId: Id | null;
  brandId: Id | null;
  documentDate: string | null;
  pageCount: number | null;
  notes: string;
  createdAt: string;
}

// ---------------------------------------------------------------- Recipes / DSL

export type Expr =
  | { lit: number }
  | { var: string }
  | { param: string }
  | { op: 'add' | 'sub' | 'mul' | 'div' | 'min' | 'max' | 'and' | 'or'; args: Expr[] }
  | { op: 'ceil' | 'floor' | 'round' | 'neg' | 'abs' | 'not'; args: [Expr] }
  | { op: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq'; args: [Expr, Expr] }
  | { op: 'if'; args: [Expr, Expr, Expr] };

export type ParamUnit = 'mm' | 'count' | 'pct' | 'm' | 'ratio' | 'per_m' | 'per_m2';

export interface RecipeParam {
  name: string;
  labelAr: string;
  labelEn: string;
  unit: ParamUnit;
  value: number | null;
  source: SourceKind | null;
  evidence: string | null;
  /** Non-approved hint shown to the user; never applied without explicit action. */
  suggested: number | null;
  helpAr?: string;
}

export type ComponentKind = 'profile' | 'reinforcement' | 'glass' | 'mesh' | 'hardware' | 'consumable';
export type CutAngle = 'MITER_45' | 'SQUARE_90';

export interface RecipeComponent {
  id: string;
  role: string;
  kind: ComponentKind;
  labelAr: string;
  labelEn: string;
  /** Pieces per opening (profiles/reinforcement/glass/mesh) or base-unit quantity (hardware). */
  count: Expr;
  lengthMm?: Expr; // profiles / reinforcement
  widthMm?: Expr; // glass / mesh
  heightMm?: Expr;
  /** For hardware/consumables: quantity per opening in the material's base unit (default = count). */
  quantity?: Expr;
  quantityUnit?: Unit;
  cutAngle?: CutAngle;
  condition?: Expr;
  evidence?: string | null;
}

export interface Recipe {
  id: Id;
  key: string;
  systemId: Id | null;
  family: OpeningFamily;
  nameAr: string;
  nameEn: string;
  version: number;
  status: TechStatus;
  params: RecipeParam[];
  derived: { name: string; expr: Expr; labelAr?: string }[];
  components: RecipeComponent[];
  /** Variables required from the opening (validated before evaluation). */
  requires: string[];
  source: string | null;
  reviewer: string | null;
  notes: string;
  parentId: Id | null;
  productionAllowed: boolean; // false for templates whose geometry is not yet verified (Banda, folding)
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------- Projects

export type GlazingType = 'single' | 'double' | 'triple';
export type GlazingMode = 'RAW_ASSEMBLY' | 'READY_MADE';

export interface GlazingSpec {
  type: GlazingType;
  mode: GlazingMode;
  paneMaterialIds: (Id | null)[]; // outside -> inside, length = panes
  gapsMm: (number | null)[];
  readyMadeMaterialId: Id | null;
}

export type ScreenType = 'none' | 'fixed' | 'sliding' | 'hinged' | 'pleated';

export interface ScreenSpec {
  type: ScreenType;
  count: number; // screen leaves per opening
  meshMaterialId: Id | null;
}

export interface GeometryNode {
  kind: 'split' | 'panel';
  orientation?: 'vertical' | 'horizontal';
  sizes?: number[]; // mm for each child; must sum to parent size
  children?: GeometryNode[];
  panel?: { type: 'fixed' | 'sliding' | 'casement' | 'tilt' | 'tilt_turn' | 'door'; hinge?: 'left' | 'right' | 'top' | 'bottom'; screen?: boolean };
}

export interface OpeningLine {
  id: Id;
  code: string;
  label: string;
  location: string;
  family: OpeningFamily;
  widthMm: number;
  heightMm: number;
  qty: number;
  systemId: Id | null;
  recipeId: Id | null;
  colorGroup: Id | null;
  glassLeaves: number;
  screenLeaves: number;
  tracks: number;
  glazing: GlazingSpec;
  screen: ScreenSpec;
  geometry: GeometryNode | null;
  notes: string;
}

export type CountRounding = 'CEILING' | 'ROUND' | 'FLOOR';

export interface QuickAreaInput {
  requestedAreaM2: DecStr;
  averageWidthMm: number;
  averageHeightMm: number;
  rounding: CountRounding;
}

export type PricingMode = 'MARKUP' | 'MARGIN';

export interface CostSettings {
  currency: string;
  glassWastePct: DecStr;
  meshWastePct: DecStr;
  profileExtraDamagePct: DecStr; // explicit extra allowance on top of actual purchased-bar waste (default 0)
  kerfMm: number | null;
  endTrimMm: number | null;
  minReusableRemnantMm: number;
  laborFabricationPerM2: DecStr | null;
  laborInstallationPerM2: DecStr | null;
  laborPerOpening: DecStr | null;
  iguAssemblyLaborPerM2: DecStr | null;
  transportFixed: DecStr | null;
  overheadPct: DecStr | null;
  contingencyPct: DecStr | null;
  pricingMode: PricingMode;
  pricingRatePct: DecStr;
  supplierDiscountPct: DecStr;
  taxPct: DecStr | null;
  otherCosts: { labelAr: string; amount: DecStr }[];
  /** Quick setup: a recipe value left empty uses the template's suggested hint, recorded as ESTIMATE_ASSUMPTION. */
  useSuggestedRecipeValues?: boolean;
}

export interface ParamOverride {
  value: number;
  source: SourceKind;
  note: string;
}

export interface Project {
  id: Id;
  number: string;
  name: string;
  customerName: string;
  customerPhone: string;
  site: string;
  status: 'DRAFT' | 'QUOTED' | 'WON' | 'LOST' | 'ARCHIVED';
  mode: 'QUICK_AREA' | 'DETAILED';
  quick: QuickAreaInput | null;
  lines: OpeningLine[];
  settings: CostSettings;
  /** recipeId -> param -> explicit owner/estimate assumption for this project. */
  paramOverrides: Record<Id, Record<string, ParamOverride>>;
  notes: string;
  isTestOnly: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------- Estimate results

export type Severity = 'info' | 'warning' | 'error' | 'blocking';

export interface Diagnostic {
  severity: Severity;
  code: string;
  params?: Record<string, string | number | null>;
  path?: string;
}

export type EstimateGate = 'BLOCKED' | 'INCOMPLETE' | 'PROVISIONAL' | 'VERIFIED_ESTIMATE';

export type LineStatus = 'priced' | 'missing_price' | 'missing_material' | 'missing_data' | 'ambiguous' | 'unit_unconfirmed';

export interface EstimateLine {
  key: string;
  kind: ComponentKind | 'igu' | 'labor';
  category: MaterialCategory | 'labor';
  role: string;
  materialId: Id | null;
  nameAr: string;
  nameEn: string;
  code: string | null;
  colorGroup: Id | null;
  netQty: DecStr; // consumption in measureUnit
  measureUnit: Unit;
  purchaseQty: DecStr | null; // in purchaseUnit
  purchaseUnit: Unit;
  wasteQty: DecStr | null;
  unitPrice: DecStr | null;
  priceUnit: Unit | null;
  priceRecordId: Id | null;
  priceStatus: PriceStatus | null;
  discountEligible: boolean | null;
  grossCost: DecStr | null;
  discount: DecStr | null;
  netCost: DecStr | null;
  status: LineStatus;
  basis: string;
  openings: { code: string; qty: number }[];
  trace: string[];
}

export interface CutBar {
  index: number;
  source: 'new' | 'remnant';
  remnantId?: string;
  stockLengthMm: number;
  cuts: { pieceId: string; lengthMm: number; label: string; angle: CutAngle | null }[];
  usedMm: number;
  kerfMm: number;
  trimMm: number;
  leftoverMm: number;
  reusable: boolean;
}

export interface CutPlan {
  materialId: Id;
  materialName: string;
  code: string | null;
  colorGroup: Id | null;
  stockLengthMm: number;
  kerfMm: number;
  trimMm: number;
  algorithm: 'FFD';
  optimality: 'FEASIBLE' | 'INFEASIBLE';
  bars: CutBar[];
  newBars: number;
  infeasible: { pieceId: string; lengthMm: number; label: string }[];
  totalRequiredMm: number;
  totalWasteMm: number;
  reusableRemnantMm: number;
}

export interface EstimateTotals {
  knownMaterials: DecStr;
  materialsComplete: boolean;
  materialsByCategory: Record<string, DecStr>;
  supplierDiscount: DecStr;
  labor: DecStr;
  transport: DecStr;
  otherCosts: DecStr;
  overhead: DecStr;
  baseCost: DecStr; // known
  contingency: DecStr;
  costWithContingency: DecStr;
  sellingNet: DecStr | null; // null when incomplete
  knownSellingNet: DecStr; // selling computed on known cost (for display only, labelled)
  tax: DecStr | null;
  sellingTotal: DecStr | null;
  profit: DecStr | null;
  costPerM2: DecStr | null;
  sellPerM2: DecStr | null;
  sellPerOpening: DecStr | null;
  areaDenominatorM2: DecStr;
  missingLines: number;
}

export interface AssumptionEntry {
  name: string;
  labelAr: string;
  value: string;
  unit: string;
  source: SourceKind | 'MISSING';
  evidence: string | null;
  scope: string;
}

export interface EstimateResult {
  engineVersion: string;
  inputHash: string;
  createdAt: string;
  projectId: Id;
  mode: Project['mode'];
  gate: EstimateGate;
  requestedAreaM2: DecStr | null;
  modeledAreaM2: DecStr;
  theoreticalCount: DecStr | null;
  modeledCount: number;
  areaVarianceM2: DecStr | null;
  openings: { lineId: Id; code: string; qty: number; areaM2: DecStr; recipeId: Id | null; recipeStatus: TechStatus | null; systemId: Id | null; glassLeaves: number; screenLeaves: number }[];
  lines: EstimateLine[];
  cutPlans: CutPlan[];
  totals: EstimateTotals;
  diagnostics: Diagnostic[];
  assumptions: AssumptionEntry[];
  priceSnapshot: { materialId: Id; priceRecordId: Id; price: DecStr; unit: Unit; effectiveDate: string; status: PriceStatus }[];
  productionAllowed: boolean;
}
