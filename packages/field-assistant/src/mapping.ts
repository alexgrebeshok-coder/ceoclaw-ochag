// Mapping of activity × machine_type → candidate estimate positions (from id-doc-draft).
import data from './mapping-data.json' with { type: 'json' };

interface Rule {
  machine_type: string;
  activity: string;
  candidate_codes: string[];
  note: string;
}

interface EstimatePosition {
  code: string;
  name: string;
  unit: string;
}

interface MappingData {
  positions: EstimatePosition[];
  rules: Rule[];
}

const positionsByCode = new Map<string, EstimatePosition>();
for (const pos of (data as MappingData).positions) {
  if (!positionsByCode.has(pos.code)) {
    positionsByCode.set(pos.code, pos);
  }
}

const rules = (data as MappingData).rules;

export function lookupCandidates(activity: string, machineType: string): EstimatePosition[] {
  const normActivity = activity.trim().toLowerCase();
  const normMachine = machineType.trim().toLowerCase();

  const rule = rules.find(
    (r) =>
      r.activity.trim().toLowerCase() === normActivity &&
      r.machine_type.trim().toLowerCase() === normMachine
  );

  if (!rule) return [];

  const candidates: EstimatePosition[] = [];
  for (const code of rule.candidate_codes) {
    const pos = positionsByCode.get(code);
    if (pos && !candidates.some((c) => c.code === pos.code)) {
      candidates.push(pos);
    }
  }
  return candidates;
}

export function allActivities(): string[] {
  return [...new Set(rules.map((r) => r.activity))];
}

export function allMachineTypes(): string[] {
  return [...new Set(rules.map((r) => r.machine_type))];
}

export function ruleNote(activity: string, machineType: string): string | null {
  const rule = rules.find(
    (r) =>
      r.activity.trim().toLowerCase() === activity.trim().toLowerCase() &&
      r.machine_type.trim().toLowerCase() === machineType.trim().toLowerCase()
  );
  return rule?.note ?? null;
}
