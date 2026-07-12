import { describe, it, expect } from 'vitest';
import { buildShiftDraft } from '../shift-draft.js';
import { buildKs6aRows, assertKs6aInvariants, isFullyHumanGated } from '../ks6a-draft.js';
import { shiftEvents, planTasks, sampleEstimates } from '../fixtures.js';

describe('buildKs6aRows - THE LAW', () => {
  it('NEVER produces volume_source === auto', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);

    for (const row of rows) {
      expect(row.volume_source).not.toBe('auto');
    }
  });

  it('numeric volume ALWAYS has volume_source set', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);

    for (const row of rows) {
      if (row.volume !== null && row.volume !== undefined) {
        expect(row.volume_source).toBeDefined();
        expect(row.volume_source).not.toBe('auto');
      }
    }
  });

  it('default rows have null volume, requires_human=true, volume_source=human', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);

    for (const row of rows) {
      expect(row.volume).toBeNull();
      expect(row.requires_human).toBe(true);
      expect(row.volume_source).toBe('human');
    }
  });

  it('draft is fully human-gated', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);

    expect(isFullyHumanGated(rows)).toBe(true);
  });

  it('with sampleEstimates: E-PV-03 has volume=24, source=estimate_pct, still requires_human', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft, { estimates: sampleEstimates });

    const pv03Row = rows.find(r => r.position.code === 'E-PV-03');
    expect(pv03Row).toBeDefined();
    expect(pv03Row!.volume).toBe(24.0);
    expect(pv03Row!.volume_source).toBe('estimate_pct');
    expect(pv03Row!.requires_human).toBe(true); // estimate is NOT acceptance

    // Other rows remain default
    const otherRows = rows.filter(r => r.position.code !== 'E-PV-03');
    for (const row of otherRows) {
      expect(row.volume).toBeNull();
      expect(row.volume_source).toBe('human');
    }
  });

  it('assertKs6aInvariants passes on builder output', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);

    expect(() => assertKs6aInvariants(rows)).not.toThrow();
  });

  it('assertKs6aInvariants THROWS on volume_source=auto (runtime guard)', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);

    const badRow = { ...rows[0], volume_source: 'auto' as any };
    expect(() => assertKs6aInvariants([badRow])).toThrow();
    try {
      assertKs6aInvariants([badRow]);
    } catch (e: any) {
      expect(e.message).toContain(rows[0].position.code);
    }
  });

  it('assertKs6aInvariants THROWS on numeric volume without volume_source', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);

    const badRow = { ...rows[0], volume: 10, volume_source: (undefined as any) };
    expect(() => assertKs6aInvariants([badRow])).toThrow();
    try {
      assertKs6aInvariants([badRow]);
    } catch (e: any) {
      expect(e.message).toContain(rows[0].position.code);
    }
  });

  it('no row has numeric volume AND requires_human=false', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft, { estimates: sampleEstimates });

    for (const row of rows) {
      if (row.volume !== null) {
        expect(row.requires_human).toBe(true);
      }
    }
  });
});
