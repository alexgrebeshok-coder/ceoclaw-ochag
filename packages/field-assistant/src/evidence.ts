import type { EvidenceUpsertInput, FieldReport, PipelineOptions } from './types.js';

export const FIELD_VOICE_SOURCE_TYPE = 'field_voice';
export const FIELD_VOICE_ENTITY_TYPE = 'field_report';

export function buildIdempotencyKey(report: FieldReport, observedAt: string): string {
  const station = report.station ?? 'unknown';
  const activity = report.workType.activity ?? 'unknown';
  const day = report.when ?? observedAt.slice(0, 10);
  return `${day}|${station}|${activity}|${report.rawText.slice(0, 80)}`;
}

export function buildEntityRef(report: FieldReport, observedAt: string): string {
  const raw = buildIdempotencyKey(report, observedAt);
  return raw
    .replace(/[^\p{L}\p{N}|+:_\-.]/gu, '_')
    .slice(0, 240);
}

function formatTitle(report: FieldReport): string {
  const work = report.workType.activityLabel ?? report.workType.activity ?? 'не распознано';
  const station = report.station ? ` · ${report.station}` : '';
  return `полевой факт: ${work}${station}`;
}

function buildSummary(report: FieldReport): string {
  const parts = [
    report.station ? `участок: ${report.station}` : null,
    report.workType.machineType ? `техника: ${report.workType.machineType}` : null,
    report.equipment.length > 0
      ? `состав: ${report.equipment.map((e) => e.machineType).join(', ')}`
      : null,
    report.volume.status === 'parsed'
      ? `объём (черновик): ${report.volume.value} ${report.volume.unit}`
      : 'объём: не указан',
    report.remarks.length > 0 ? `замечания: ${report.remarks.join('; ')}` : null,
  ].filter(Boolean);
  return parts.join(' · ');
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, Math.round(value * 100) / 100));
}

export function mapFieldReportToEvidence(
  report: FieldReport,
  options: PipelineOptions = {}
): EvidenceUpsertInput {
  const sourceType = options.sourceType ?? FIELD_VOICE_SOURCE_TYPE;
  const observedAt = options.observedAt ?? new Date().toISOString();
  const idempotencyKey = buildIdempotencyKey(report, observedAt);

  return {
    sourceType,
    sourceRef: options.sourceRef ?? report.sourceRef ?? null,
    entityType: FIELD_VOICE_ENTITY_TYPE,
    entityRef: buildEntityRef(report, observedAt),
    projectId: options.projectId ?? null,
    title: formatTitle(report),
    summary: buildSummary(report),
    observedAt,
    reportedAt: observedAt,
    confidence: clampConfidence(report.confidence),
    verificationStatus: 'reported',
    metadata: {
      idempotencyKey,
      source: report.source,
      shiftDate: report.when,
      station: report.station,
      activity: report.workType.activity,
      activityLabel: report.workType.activityLabel,
      machineType: report.workType.machineType,
      candidateCodes: report.workType.candidateCodes.join(',') || null,
      workStatus: report.workType.status,
      volumeValue: report.volume.value,
      volumeUnit: report.volume.unit,
      volumeStatus: report.volume.status,
      remarks: report.remarks.join('; ') || null,
      rawText: report.rawText,
      humanGate: true,
      pipeline: 'field-assistant/v0.1',
      attachmentRef: report.sourceRef ? `field-voice://audio/${report.sourceRef}` : null,
    },
  };
}
