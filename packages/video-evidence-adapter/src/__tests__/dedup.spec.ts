import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, it, expect } from 'vitest';

import { filterNewEvents, loadStateFile, markKeysProcessed } from '../dedup.js';
import { buildIdempotencyKey } from '../mapping.js';
import { shiftEvents } from '../fixtures.js';

describe('dedup', () => {
  it('skips events already present in state file keys', () => {
    const key = buildIdempotencyKey(shiftEvents[0]!);
    const processed = new Set([key]);
    const result = filterNewEvents(shiftEvents, processed);

    expect(result.skipped).toBe(1);
    expect(result.events).toHaveLength(2);
    expect(result.keys).toHaveLength(2);
  });

  it('persists processed keys for idempotent reruns', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vea-state-'));
    const statePath = join(dir, 'state.json');
    const keys = shiftEvents.map(buildIdempotencyKey);

    markKeysProcessed(statePath, keys.slice(0, 2));
    const state = loadStateFile(statePath);
    expect(state.processedKeys).toEqual(expect.arrayContaining(keys.slice(0, 2)));

    markKeysProcessed(statePath, keys.slice(2), state);
    const reread = JSON.parse(readFileSync(statePath, 'utf8'));
    expect(reread.processedKeys).toHaveLength(3);
  });
});
