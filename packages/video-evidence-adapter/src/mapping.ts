import type { AdapterOptions, EvidenceUpsertInput, VideoFactEvent } from './types.js';

export const VIDEO_FACT_SOURCE_TYPE = 'video_fact:mlx_pipeline';
export const VIDEO_FACT_ENTITY_TYPE = 'video_fact_event';

/** Idempotency key: clip_id + period start + work-type token (per наряд B1). */
export function buildIdempotencyKey(event: VideoFactEvent): string {
  return `${event.clip_id}|${event.start}|${event.activity}`;
}

/** Stable entityRef for Prisma @@unique([sourceType, entityType, entityRef]). */
export function buildEntityRef(event: VideoFactEvent): string {
  const raw = buildIdempotencyKey(event);
  // \p{L}\p{N} — не зачищать кириллицу: наши activity русские, ASCII-only slug
  // коллапсировал разные виды работ в один ключ (ложная идемпотентность при POST)
  return raw
    .replace(/[^\p{L}\p{N}|+:_\-.]/gu, '_')
    .slice(0, 240);
}

function formatActivityLabel(activity: string): string {
  return activity.replace(/_/g, ' ');
}

function buildSummary(event: VideoFactEvent): string {
  const parts = [
    event.station ? `участок: ${event.station}` : null,
    `длительность: ${event.duration_h.toFixed(2)} ч`,
    event.camera ? `камера: ${event.camera}` : null,
  ].filter(Boolean);
  return parts.join(' · ');
}

export function mapVideoFactEventToEvidence(
  event: VideoFactEvent,
  options: AdapterOptions = {}
): EvidenceUpsertInput {
  const sourceType = options.sourceType ?? VIDEO_FACT_SOURCE_TYPE;
  const idempotencyKey = buildIdempotencyKey(event);

  return {
    sourceType,
    sourceRef: event.clip_id,
    entityType: VIDEO_FACT_ENTITY_TYPE,
    entityRef: buildEntityRef(event),
    projectId: options.projectId ?? null,
    title: `${event.machine_type} · ${formatActivityLabel(event.activity)}`,
    summary: buildSummary(event),
    observedAt: event.start,
    reportedAt: event.end,
    confidence: clampConfidence(event.confidence),
    verificationStatus: 'observed',
    metadata: {
      idempotencyKey,
      eventId: event.event_id,
      shiftDate: event.shift_date,
      machineType: event.machine_type,
      activity: event.activity,
      durationH: event.duration_h,
      clipId: event.clip_id,
      clipRef: `video-fact://clip/${event.clip_id}`,
      attachmentRef: `video-fact://clip/${event.clip_id}`,
      station: event.station ?? null,
      taskId: event.task_id ?? null,
      camera: event.camera ?? null,
      pipeline: 'openclaw-workspace/video_fact_offline',
    },
  };
}

export function mapVideoFactEventsToEvidence(
  events: VideoFactEvent[],
  options: AdapterOptions = {}
): EvidenceUpsertInput[] {
  return events.map((event) => mapVideoFactEventToEvidence(event, options));
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, Math.round(value * 100) / 100));
}
