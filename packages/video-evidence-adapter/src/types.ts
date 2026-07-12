/** Video-fact shift event — same contract as id-doc-draft / activity_summary pipeline. */
export interface VideoFactEvent {
  event_id: string;
  shift_date: string;
  start: string;
  end: string;
  machine_type: string;
  activity: string;
  duration_h: number;
  confidence: number;
  clip_id: string;
  station?: string;
  task_id?: string;
  camera?: string;
}

export type EvidenceVerificationStatus = 'reported' | 'observed' | 'verified';

export interface EvidenceMetadata {
  [key: string]: string | number | boolean | null;
}

/** CEOClaw evidence ledger upsert contract (lib/evidence/types.ts). */
export interface EvidenceUpsertInput {
  sourceType: string;
  sourceRef?: string | null;
  entityType: string;
  entityRef: string;
  projectId?: string | null;
  title: string;
  summary?: string | null;
  observedAt: string;
  reportedAt?: string | null;
  confidence: number;
  verificationStatus: EvidenceVerificationStatus;
  metadata?: EvidenceMetadata;
}

export interface AdapterOptions {
  projectId?: string | null;
  sourceType?: string;
}

export interface AdapterRunReport {
  mode: 'dry-run' | 'post';
  inputPath: string;
  totalEvents: number;
  skippedDuplicate: number;
  toSubmit: number;
  records: EvidenceUpsertInput[];
  idempotencyKeys: string[];
}

export interface AdapterStateFile {
  version: 1;
  processedKeys: string[];
  lastRunAt?: string;
}

export interface PostResult {
  posted: number;
  skipped: number;
  errors: Array<{ entityRef: string; message: string }>;
}
