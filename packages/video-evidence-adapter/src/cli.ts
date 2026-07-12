#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

import {
  DEFAULT_STATE_FILENAME,
  filterNewEvents,
  loadStateFile,
  markKeysProcessed,
} from './dedup.js';
import { mapVideoFactEventsToEvidence } from './mapping.js';
import { postEvidenceRecords } from './post.js';
import type { AdapterRunReport, VideoFactEvent } from './types.js';

export interface CliOptions {
  inputPath: string;
  dryRun: boolean;
  postBaseUrl?: string;
  stateFile?: string;
  projectId?: string;
}

export function parseArgs(argv: string[]): CliOptions {
  const positional: string[] = [];
  let dryRun = true;
  let postBaseUrl: string | undefined;
  let stateFile: string | undefined;
  let projectId: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg === '--post') {
      dryRun = false;
      postBaseUrl = argv[i + 1];
      if (!postBaseUrl) {
        throw new Error('--post requires a base URL (e.g. http://localhost:3000)');
      }
      i += 1;
      continue;
    }
    if (arg === '--state-file') {
      stateFile = argv[i + 1];
      if (!stateFile) {
        throw new Error('--state-file requires a path');
      }
      i += 1;
      continue;
    }
    if (arg === '--project-id') {
      projectId = argv[i + 1];
      if (!projectId) {
        throw new Error('--project-id requires a value');
      }
      i += 1;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    }
    positional.push(arg);
  }

  if (positional.length !== 1) {
    throw new Error('Usage: video-evidence-adapter <events.json> [--dry-run] [--post <base-url>]');
  }

  return {
    inputPath: positional[0]!,
    dryRun,
    postBaseUrl,
    stateFile,
    projectId,
  };
}

export function loadVideoFactEvents(inputPath: string): VideoFactEvent[] {
  const raw = JSON.parse(readFileSync(resolve(inputPath), 'utf8'));
  if (!Array.isArray(raw)) {
    throw new Error('Input JSON must be an array of video-fact events');
  }
  return raw as VideoFactEvent[];
}

export function defaultStatePath(inputPath: string, override?: string): string {
  if (override) return resolve(override);
  return join(resolve(inputPath, '..'), DEFAULT_STATE_FILENAME);
}

export async function runAdapter(
  options: CliOptions,
  deps: { post?: typeof postEvidenceRecords } = {}
): Promise<AdapterRunReport> {
  const events = loadVideoFactEvents(options.inputPath);
  const statePath = defaultStatePath(options.inputPath, options.stateFile);
  const state = loadStateFile(statePath);
  const processed = new Set(state.processedKeys);

  const { events: freshEvents, keys, skipped } = filterNewEvents(events, processed);
  const records = mapVideoFactEventsToEvidence(freshEvents, {
    projectId: options.projectId ?? null,
  });

  const report: AdapterRunReport = {
    mode: options.dryRun ? 'dry-run' : 'post',
    inputPath: options.inputPath,
    totalEvents: events.length,
    skippedDuplicate: skipped,
    toSubmit: records.length,
    records,
    idempotencyKeys: keys,
  };

  if (!options.dryRun) {
    if (!options.postBaseUrl) {
      throw new Error('--post <base-url> is required when not in dry-run mode');
    }
    const postFn = deps.post ?? postEvidenceRecords;
    await postFn(options.postBaseUrl, records);
    if (keys.length > 0) {
      markKeysProcessed(statePath, keys, state);
    }
  }

  return report;
}

export function formatDryRunReport(report: AdapterRunReport): string {
  const lines = [
    `# video-evidence-adapter ${report.mode}`,
    `input: ${basename(report.inputPath)}`,
    `total: ${report.totalEvents}, new: ${report.toSubmit}, skipped_dup: ${report.skippedDuplicate}`,
    '',
    JSON.stringify(report.records, null, 2),
  ];
  return lines.join('\n');
}

async function main(argv: string[]): Promise<number> {
  try {
    const options = parseArgs(argv);
    const report = await runAdapter(options);
    console.log(formatDryRunReport(report));
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`video-evidence-adapter: ${message}`);
    return 1;
  }
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('/cli.ts') || process.argv[1].endsWith('/cli.js'));

if (isDirectRun) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
