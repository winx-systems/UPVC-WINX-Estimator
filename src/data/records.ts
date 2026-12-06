// Persistence-level records that are not part of the pure estimating domain.
import type { Candidate } from '../importer/interpret';
import type { CostSettings, EstimateGate, EstimateResult, GlazingSpec, Id, Project, ScreenSpec, SourceKind, Unit } from '../domain/types';

export type ImportBatchStatus = 'STAGED' | 'APPROVED' | 'PARTIAL' | 'DISCARDED';

export interface ImportBatch {
  id: Id;
  documentId: Id | null;
  sha256: string;
  filename: string;
  fileKind: string;
  brandId: Id | null;
  supplierId: Id | null;
  effectiveDate: string | null;
  currency: string;
  documentKind: 'PROFILE_PRICE_LIST' | 'ACCESSORY_PRICE_LIST' | 'UNKNOWN';
  status: ImportBatchStatus;
  stats: Record<string, unknown>;
  identityNotes: string[];
  errors: string[];
  createdAt: string;
  approvedAt: string | null;
  notes: string;
}

export type RowDecision = 'PENDING' | 'ACCEPT' | 'REJECT';

/** Owner edits applied on top of an extracted candidate before approval (never overwrite evidence). */
export interface CandidateEdits {
  code?: string | null;
  name?: string;
  category?: Candidate['category'];
  role?: string | null;
  colorGroup?: string | null;
  priceUnit?: Unit;
  packSize?: number | null;
  stockLengthMm?: number | null;
  stockLengthConfirmed?: boolean;
  discountEligible?: boolean | null;
  systemId?: Id | null;
  price?: string | null; // override of the primary price (rare; audited)
  notes?: string;
}

export interface ImportRow {
  id: Id;
  batchId: Id;
  key: string;
  candidate: Candidate;
  decision: RowDecision;
  edits: CandidateEdits;
  /** Existing material this row updates (null = create new). */
  matchMaterialId: Id | null;
  matchReason: string | null;
  resultMaterialId: Id | null;
  resultPriceId: Id | null;
  updatedAt: string;
}

export interface EstimateRecord {
  id: Id;
  projectId: Id;
  revision: number;
  label: string;
  gate: EstimateGate;
  sellingTotal: string | null;
  knownMaterials: string;
  createdAt: string;
  projectSnapshot: Project;
  result: EstimateResult;
}

export interface QuoteRecord {
  id: Id;
  projectId: Id;
  estimateId: Id;
  number: string;
  createdAt: string;
  validUntil: string | null;
  terms: string;
  status: 'DRAFT' | 'ISSUED' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED';
  /** Frozen document data: quotes never change when catalog prices change later. */
  snapshot: Record<string, unknown>;
}

export interface AuditEvent {
  id: Id;
  at: string;
  entity: string;
  entityId: Id;
  action: 'create' | 'update' | 'archive' | 'restore' | 'delete' | 'import' | 'approve' | 'bulk_price' | 'migrate' | 'backup';
  summary: string;
  before?: unknown;
  after?: unknown;
}

export interface CompanyProfile {
  nameAr: string;
  nameEn: string;
  phone: string;
  address: string;
  email: string;
  taxNumber: string;
  quoteTermsAr: string;
  quoteValidityDays: number;
}

export interface AppSettings {
  language: 'ar' | 'en';
  uiMode: 'simple' | 'advanced';
  company: CompanyProfile;
  defaultCostSettings: CostSettings;
  defaultSourceKind: SourceKind;
  onboardingDone: boolean;
  autoBackupKeep: number;
  /** Defaults for a new opening (set by the quick setup). */
  lineDefaults?: { glazing: GlazingSpec; screen: ScreenSpec; glassLeaves: number; screenLeaves: number };
  /** When the owner last applied the quick setup (approximate values for fast quoting). */
  quickSetupAppliedAt?: string | null;
}
