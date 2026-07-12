// Build КС-6а draft rows from a shift draft, with THE LAW enforced.
import type { ShiftDraft, Ks6aRow, EstimateMap, VolumeSource } from './types.js';

/**
 * Build КС-6а rows from a shift draft.
 * For each ActivityBlock, emit ONE row PER candidate position (the system does NOT pick).
 */
export function buildKs6aRows(draft: ShiftDraft, opts?: { estimates?: EstimateMap }): Ks6aRow[] {
  const rows: Ks6aRow[] = [];

  for (const block of draft.activities) {
    for (const candidate of block.candidates) {
      const est = opts?.estimates?.[candidate.code];
      let volume: number | null = null;
      let volumeSource: VolumeSource = 'human';
      let note = 'объём требует заполнения человеком (замер/геодезия)';

      if (est) {
        volume = est.volume;
        volumeSource = 'estimate_pct';
        note = `оценка по % плана${est.basis ? ' (' + est.basis + ')' : ''}; требует подтверждения`;
      }

      rows.push({
        position: candidate,
        volume,
        volume_source: volumeSource,
        requires_human: true, // ALWAYS gated — even with estimates
        evidence: block.clip_ids,
        activity: block.activity,
        machine_type: block.machine_type,
        note
      });
    }
  }

  assertKs6aInvariants(rows);
  return rows;
}

/**
 * Assert R1 guard: no row has volume_source === 'auto' and numeric volumes always have a source.
 */
export function assertKs6aInvariants(rows: Ks6aRow[]): void {
  for (const row of rows) {
    if ((row.volume_source as string) === 'auto') {
      throw new Error(`R1 violation: position ${row.position.code} has volume_source='auto'`);
    }

    if (row.volume !== null && row.volume !== undefined) {
      if (row.volume_source === null || row.volume_source === undefined) {
        throw new Error(`R1 violation: position ${row.position.code} has numeric volume but no volume_source`);
      }
    }
  }
}

/**
 * Check if all rows are human-gated (draft discipline).
 */
export function isFullyHumanGated(rows: Ks6aRow[]): boolean {
  return rows.every(row => row.requires_human === true);
}
