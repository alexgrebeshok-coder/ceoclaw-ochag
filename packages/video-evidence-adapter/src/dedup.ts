import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

import { buildIdempotencyKey } from './mapping.js';
import type { AdapterStateFile, EvidenceUpsertInput, VideoFactEvent } from './types.js';

export const DEFAULT_STATE_FILENAME = '.video-evidence-adapter-state.json';

export function loadStateFile(path: string): AdapterStateFile {
  if (!existsSync(path)) {
    return { version: 1, processedKeys: [] };
  }
  const raw = JSON.parse(readFileSync(path, 'utf8')) as AdapterStateFile;
  if (raw.version !== 1 || !Array.isArray(raw.processedKeys)) {
    throw new Error(`Invalid adapter state file: ${path}`);
  }
  return raw;
}

export function saveStateFile(path: string, state: AdapterStateFile): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

export function filterNewEvents(
  events: VideoFactEvent[],
  processedKeys: ReadonlySet<string>
): { events: VideoFactEvent[]; keys: string[]; skipped: number } {
  const fresh: VideoFactEvent[] = [];
  const keys: string[] = [];

  for (const event of events) {
    const key = buildIdempotencyKey(event);
    if (processedKeys.has(key)) {
      continue;
    }
    fresh.push(event);
    keys.push(key);
  }

  return {
    events: fresh,
    keys,
    skipped: events.length - fresh.length,
  };
}

export function markKeysProcessed(
  statePath: string,
  keys: string[],
  state: AdapterStateFile = loadStateFile(statePath)
): AdapterStateFile {
  const merged = new Set([...state.processedKeys, ...keys]);
  const next: AdapterStateFile = {
    version: 1,
    processedKeys: [...merged].sort(),
    lastRunAt: new Date().toISOString(),
  };
  saveStateFile(statePath, next);
  return next;
}

export function entityRefsFromRecords(records: EvidenceUpsertInput[]): string[] {
  return records.map((record) => record.entityRef);
}
