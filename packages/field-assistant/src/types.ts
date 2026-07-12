/** Structured field report extracted from foreman voice/text (human-gated draft). */
export interface FieldReportEquipment {
  machineType: string;
  count: number | null;
  detail: string | null;
}

export type FieldMatchStatus = 'matched' | 'partial' | 'unknown';

export interface FieldReportWorkType {
  activity: string | null;
  activityLabel: string | null;
  machineType: string | null;
  candidateCodes: string[];
  status: FieldMatchStatus;
  note: string | null;
}

export interface FieldReportVolume {
  value: number | null;
  unit: string | null;
  raw: string | null;
  status: 'parsed' | 'unknown';
}

export interface FieldReport {
  when: string | null;
  station: string | null;
  workType: FieldReportWorkType;
  equipment: FieldReportEquipment[];
  volume: FieldReportVolume;
  remarks: string[];
  source: 'field-voice';
  confidence: number;
  rawText: string;
  sourceRef?: string | null;
}

/** CEOClaw evidence ledger upsert contract (aligned with video-evidence-adapter). */
export type EvidenceVerificationStatus = 'reported' | 'observed' | 'verified';

export interface EvidenceMetadata {
  [key: string]: string | number | boolean | null;
}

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

export interface PipelineOptions {
  projectId?: string | null;
  sourceType?: string;
  observedAt?: string;
  sourceRef?: string | null;
}

export interface PipelineResult {
  report: FieldReport;
  transcript: string;
  asrUsed: boolean;
  inboxMarkdown: string;
  evidence: EvidenceUpsertInput;
}
