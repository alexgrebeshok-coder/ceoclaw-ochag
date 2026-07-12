#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { isAsrAvailable } from './asr.js';
import { buildInboxAppend, runPipeline } from './pipeline.js';
import type { FieldReport, PipelineResult } from './types.js';

export interface CliOptions {
  text?: string;
  audioPath?: string;
  inboxPath?: string;
  dryRun: boolean;
  projectId?: string;
  fallbackDate?: string;
  json: boolean;
}

export function parseArgs(argv: string[]): CliOptions {
  let text: string | undefined;
  let audioPath: string | undefined;
  let inboxPath: string | undefined;
  let dryRun = true;
  let projectId: string | undefined;
  let fallbackDate: string | undefined;
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--text') {
      text = argv[i + 1];
      if (!text) throw new Error('--text requires a value');
      i += 1;
      continue;
    }
    if (arg === '--audio') {
      audioPath = argv[i + 1];
      if (!audioPath) throw new Error('--audio requires a path');
      i += 1;
      continue;
    }
    if (arg === '--inbox') {
      inboxPath = argv[i + 1];
      if (!inboxPath) throw new Error('--inbox requires a path');
      i += 1;
      continue;
    }
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg === '--write-inbox') {
      dryRun = false;
      continue;
    }
    if (arg === '--project-id') {
      projectId = argv[i + 1];
      if (!projectId) throw new Error('--project-id requires a value');
      i += 1;
      continue;
    }
    if (arg === '--date') {
      fallbackDate = argv[i + 1];
      if (!fallbackDate) throw new Error('--date requires YYYY-MM-DD');
      i += 1;
      continue;
    }
    if (arg === '--json') {
      json = true;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    }
    if (!audioPath && !text) {
      audioPath = arg;
    }
  }

  if (!text && !audioPath) {
    throw new Error(
      'Usage: field-assistant (--text "<memo>" | --audio <file.m4a>) [--inbox <path>] [--dry-run] [--json]'
    );
  }

  return { text, audioPath, inboxPath, dryRun, projectId, fallbackDate, json };
}

export function formatDryRunOutput(result: PipelineResult): string {
  return [
    '# field-assistant dry-run',
    `asr: ${result.asrUsed}`,
    `transcript: ${result.transcript}`,
    '',
    '## FieldReport',
    JSON.stringify(result.report, null, 2),
    '',
    '## evidence (dry-run)',
    JSON.stringify(result.evidence, null, 2),
    '',
    '## inbox markdown',
    result.inboxMarkdown,
  ].join('\n');
}

export async function runCli(options: CliOptions): Promise<PipelineResult> {
  const result = await runPipeline({
    text: options.text,
    audioPath: options.audioPath ? resolve(options.audioPath) : undefined,
    fallbackDate: options.fallbackDate,
    options: {
      projectId: options.projectId ?? null,
      sourceRef: options.audioPath ?? null,
    },
  });

  if (options.inboxPath) {
    const inboxFile = resolve(options.inboxPath);
    const existing = existsSync(inboxFile) ? readFileSync(inboxFile, 'utf8') : null;
    const next = buildInboxAppend(existing, result);
    if (!options.dryRun) {
      writeFileSync(inboxFile, next, 'utf8');
    }
  }

  return result;
}

async function main(argv: string[]): Promise<number> {
  try {
    const options = parseArgs(argv);
    const result = await runCli(options);
    if (options.json) {
      console.log(JSON.stringify({ ...result, asrAvailable: isAsrAvailable() }, null, 2));
    } else {
      console.log(formatDryRunOutput(result));
    }
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`field-assistant: ${message}`);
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

export type { FieldReport };
