import { lookupCandidates, ruleNote } from './mapping.js';
import type { FieldReport, FieldReportEquipment } from './types.js';
import {
  extractMachines,
  extractRemarks,
  extractStation,
  extractVolume,
  extractWhen,
  matchWorkType,
  normalizeText,
} from './vocabulary.js';

export interface ParseOptions {
  fallbackDate?: string;
  sourceRef?: string | null;
}

export function parseFieldReport(rawText: string, options: ParseOptions = {}): FieldReport {
  const text = normalizeText(rawText);
  const work = matchWorkType(text);
  const machines = extractMachines(text);
  const station = extractStation(text);
  const volume = extractVolume(text);
  const remarks = extractRemarks(text);
  const when = extractWhen(text, options.fallbackDate);

  let machineType = work?.machineType ?? null;
  if (!machineType && machines.length > 0) {
    machineType = machines[0]!.machineType;
  }

  let activity = work?.activity ?? null;
  let activityLabel = work?.label ?? null;
  let status: FieldReport['workType']['status'] = 'unknown';
  let candidateCodes: string[] = [];
  let note: string | null = null;

  if (activity && machineType) {
    const candidates = lookupCandidates(activity, machineType);
    candidateCodes = candidates.map((c) => c.code);
    note = ruleNote(activity, machineType);
    status = candidateCodes.length > 0 ? 'matched' : 'partial';
  } else if (activity || machineType) {
    status = 'partial';
  }

  const equipment = buildEquipmentList(machines, machineType);
  const confidence = computeConfidence({ work, station, machines, volume, remarks, status });

  return {
    when,
    station,
    workType: {
      activity,
      activityLabel,
      machineType,
      candidateCodes,
      status,
      note,
    },
    equipment,
    volume: {
      value: volume.value,
      unit: volume.unit,
      raw: volume.raw,
      status: volume.value !== null ? 'parsed' : 'unknown',
    },
    remarks,
    source: 'field-voice',
    confidence,
    rawText: text,
    sourceRef: options.sourceRef ?? null,
  };
}

function buildEquipmentList(
  machines: Array<{ machineType: string; count: number | null; detail: string | null }>,
  primaryMachine: string | null
): FieldReportEquipment[] {
  if (machines.length > 0) {
    return machines.map((m) => ({
      machineType: m.machineType,
      count: m.count,
      detail: m.detail,
    }));
  }
  if (primaryMachine) {
    return [{ machineType: primaryMachine, count: null, detail: null }];
  }
  return [];
}

function computeConfidence(input: {
  work: ReturnType<typeof matchWorkType>;
  station: string | null;
  machines: Array<{ machineType: string }>;
  volume: { value: number | null };
  remarks: string[];
  status: FieldReport['workType']['status'];
}): number {
  let score = 0.35;
  if (input.work) score += 0.25;
  if (input.station) score += 0.15;
  if (input.machines.length > 0) score += 0.1;
  if (input.status === 'matched') score += 0.1;
  if (input.status === 'partial') score += 0.05;
  if (input.volume.value !== null) score += 0.05;
  if (input.remarks.length > 0) score += 0.05;
  return Math.min(1, Math.round(score * 100) / 100);
}
