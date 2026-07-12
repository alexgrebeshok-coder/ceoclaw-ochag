// Mapping of activity × machine_type → candidate estimate positions.
import data from './mapping-data.json' with { type: 'json' };
import type { EstimatePosition } from './types.js';

interface Rule {
  machine_type: string;
  activity: string;
  candidate_codes: string[];
  note: string;
}

interface MappingData {
  positions: EstimatePosition[];
  rules: Rule[];
}

// Build lookup index for positions
const positionsByCode = new Map<string, EstimatePosition>();
for (const pos of (data as MappingData).positions) {
  if (!positionsByCode.has(pos.code)) {
    positionsByCode.set(pos.code, pos);
  }
}

// Build lookup for rules
const rules = (data as MappingData).rules;

/**
 * Find candidate positions for a given activity and machine type.
 * Returns empty array when no rule matches (never throws).
 */
export function lookupCandidates(activity: string, machineType: string): EstimatePosition[] {
  const normActivity = activity.trim().toLowerCase();
  const normMachine = machineType.trim().toLowerCase();

  const rule = rules.find(
    r => r.activity.trim().toLowerCase() === normActivity && r.machine_type.trim().toLowerCase() === normMachine
  );

  if (!rule) {
    return [];
  }

  const candidates: EstimatePosition[] = [];
  for (const code of rule.candidate_codes) {
    const pos = positionsByCode.get(code);
    if (pos && !candidates.some(c => c.code === pos.code)) {
      candidates.push(pos);
    }
  }

  return candidates;
}

/**
 * Get all defined estimate positions (deduplicated by code).
 */
export function allPositions(): EstimatePosition[] {
  return Array.from(positionsByCode.values());
}
