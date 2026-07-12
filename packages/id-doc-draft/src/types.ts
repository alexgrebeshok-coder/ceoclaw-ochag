// Video-fact event — the shape the offline video pipeline emits per shift (work type,
// machine, time, confidence, clip link). See openclaw-workspace/tools/video_fact_offline.py
// + activity_summary.py: canonical equipment kinds are e.g. 'автогрейдер','каток','самосвал',
// 'асфальтоукладчик'; activity is a work-type token.
export interface VideoFactEvent {
  event_id: string;
  shift_date: string;       // YYYY-MM-DD
  start: string;            // ISO datetime
  end: string;              // ISO datetime
  machine_type: string;     // canonical kind, e.g. 'автогрейдер'
  activity: string;         // work-type token, e.g. 'планировка_грунта'
  duration_h: number;       // hours of active work (EVIDENCE, never a physical volume)
  confidence: number;       // 0..1
  clip_id: string;          // evidence link back to video pipeline
  station?: string;         // ПК / участок, e.g. 'ПК 12+00 – ПК 15+00'
  task_id?: string;         // link to PlanTask.id
  camera?: string;
}

// Structurally compatible with @ceoclaw/pm-mcp-core Task — kept local (no hard workspace dep,
// monorepo links via aliases). A pm-mcp-core Task is assignable to PlanTask.
export interface PlanTask {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  status: string;
  priority?: string;
  assignee?: string;
  estimatedHours?: number;
  actualHours?: number;
}

// One estimate/smeta position. Candidates come from the mapping; the system never auto-closes.
export interface EstimatePosition {
  code: string;   // illustrative ФЕР-гл.27-style code, e.g. 'E-ZP-01'
  name: string;   // Russian work name
  unit: string;   // unit of measure, e.g. '1000 м²', 'т', '100 м³'
}

export interface EquipmentBlock {
  machine_type: string;
  total_duration_h: number;
  activities: string[];
  clip_ids: string[];
  confidence_avg: number;
}

export interface ActivityBlock {
  activity: string;
  machine_type: string;
  duration_h: number;
  confidence: number;
  clip_ids: string[];
  station?: string;
  task?: PlanTask;                // resolved plan reference, if any event referenced it
  candidates: EstimatePosition[]; // from mapping — CANDIDATES, not a chosen position
}

export interface ShiftDraft {
  shift_id: string;
  period: { date: string; start: string; end: string };
  plan_task?: PlanTask;           // primary task (majority of events), if any
  equipment: EquipmentBlock[];    // time-at-work by machine type
  activities: ActivityBlock[];    // work breakdown + candidate positions + evidence
  events_count: number;
  source: 'video-fact';
  disclaimer: string;             // hardcoded: volumes are NEVER derived from video
}

// THE LAW encoded in a type: 'auto' is not a member.
export type VolumeSource = 'human' | 'estimate_pct' | 'geodesy';

export interface Ks6aRow {
  position: EstimatePosition;
  volume: number | null;          // null = not yet filled (default)
  volume_source: VolumeSource;    // ALWAYS set; never absent; never 'auto'
  requires_human: boolean;        // true when a human must still fill/confirm
  evidence: string[];             // clip_ids backing this row
  activity: string;
  machine_type: string;
  note?: string;
}

// Optional proposed-volume input — still gated (requires_human stays true).
export type EstimateMap = Record<string, { volume: number; basis?: string }>; // keyed by position.code
