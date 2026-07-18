#!/usr/bin/env node
/**
 * @ceoclaw/pm-mcp-core — pm-backfill CLI
 *
 * One-time backfill: JSON storage (default ~/.freeclaude/pm/*.json, same as
 * JsonFileAdapter) → api backend (CeoclawApiAdapter → CEOClaw REST → Postgres).
 * See package README "Migration status" — no backfill existed before this CLI.
 *
 * Idempotent: the api mints its own ids on create (client-supplied `id` is
 * never honored — see prisma Project/Task `@id` with server-side randomUUID()
 * in app/api/{projects,tasks}/route.ts), so re-running by id-equality against
 * the api is not possible. Instead a local ledger file
 * (default <dir>/.pm-backfill-ledger.json) maps jsonId → apiId for every
 * project/task/evm-record already migrated; re-running skips anything already
 * in the ledger. Dry-run (default, no --apply) never touches the ledger or
 * the network — it only reads json + ledger and prints a plan.
 *
 * Known gaps surfaced while building this (not fixed here, out of scope):
 * - CeoclawApiAdapter.createTask does not forward `actualHours` in its POST
 *   body — actual-cost history will not carry over even once tasks migrate.
 * - CeoclawApiAdapter.recordEVM POSTs /api/evm/record, which does not exist
 *   in app/api/evm/* yet (only GET routes: /, /snapshot, /history). EVM
 *   backfill will fail against a real server until that endpoint ships;
 *   failures are caught per-record (evm.errors), they do not abort the run.
 */

import { dirname, basename, join } from 'node:path';

import type { StorageAdapter } from '../contract.js';
import type { Project, Task, EVMData } from '../types.js';
import { readJSON, writeJSON, DEFAULT_PM_DIR } from '../json-file-adapter.js';
import { CeoclawApiAdapter } from '../api-adapter.js';

// ── Ledger (idempotency) ─────────────────────────────────────────────────────

export interface BackfillLedger {
  projects: Record<string, string>; // jsonProjectId -> apiProjectId
  tasks: Record<string, string>; // jsonTaskId -> apiTaskId
  evm: Record<string, true>; // `${jsonProjectId}:${date}` -> migrated
}

function emptyLedger(): BackfillLedger {
  return { projects: {}, tasks: {}, evm: {} };
}

function loadLedger(ledgerPath: string): BackfillLedger {
  return readJSON<BackfillLedger>(basename(ledgerPath), emptyLedger(), dirname(ledgerPath));
}

function saveLedger(ledgerPath: string, ledger: BackfillLedger): void {
  writeJSON(basename(ledgerPath), ledger, dirname(ledgerPath));
}

// ── Options / Result ──────────────────────────────────────────────────────────

export interface BackfillOptions {
  dir: string;
  ledgerPath?: string;
  apply: boolean; // false (default) = dry-run: read-only, no adapter calls
  adapter?: StorageAdapter; // required when apply=true
}

export interface BackfillCounts {
  read: number;
  migrated: number; // dry-run: "would migrate"; apply: actually migrated
  skipped: number; // already in ledger
  errors: number;
}

export interface BackfillResult {
  dryRun: boolean;
  ledgerPath: string;
  projects: BackfillCounts;
  tasks: BackfillCounts;
  evm: BackfillCounts;
  plan: string[];
  warnings: string[];
}

function zeroCounts(): BackfillCounts {
  return { read: 0, migrated: 0, skipped: 0, errors: 0 };
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Read JSON storage + ledger, then either print a plan (dry-run) or write to
 * `opts.adapter` and update the ledger (apply). Order matters: projects first
 * (so tasks/evm can remap their old projectId → new api projectId), then
 * tasks, then evm.
 */
export async function runBackfill(opts: BackfillOptions): Promise<BackfillResult> {
  const dryRun = !opts.apply;
  if (opts.apply && !opts.adapter) {
    throw new Error('runBackfill: adapter is required when apply=true');
  }

  const ledgerPath = opts.ledgerPath ?? join(opts.dir, '.pm-backfill-ledger.json');
  const ledger = loadLedger(ledgerPath);

  const projects = readJSON<Project[]>('projects.json', [], opts.dir);
  const tasks = readJSON<Task[]>('tasks.json', [], opts.dir);
  const evmData = readJSON<EVMData[]>('evm.json', [], opts.dir);

  const result: BackfillResult = {
    dryRun,
    ledgerPath,
    projects: zeroCounts(),
    tasks: zeroCounts(),
    evm: zeroCounts(),
    plan: [],
    warnings: [],
  };

  // Can `oldProjectId` be resolved to an api project — either already
  // migrated (ledger) or about to be in this same run (present in projects.json)?
  const resolvesToProject = (oldProjectId: string): boolean =>
    Boolean(ledger.projects[oldProjectId]) || projects.some((p) => p.id === oldProjectId);

  // ── Projects ────────────────────────────────────────────────────────────
  result.projects.read = projects.length;
  for (const p of projects) {
    if (ledger.projects[p.id]) {
      result.projects.skipped += 1;
      continue;
    }
    if (dryRun) {
      result.plan.push(`[project] create "${p.name}" (json id ${p.id})`);
      result.projects.migrated += 1;
      continue;
    }
    try {
      const created = await opts.adapter!.createProject({
        name: p.name,
        description: p.description,
        budget: p.budget,
        currency: p.currency,
        status: p.status,
      });
      ledger.projects[p.id] = created.id;
      result.projects.migrated += 1;
    } catch (err) {
      result.projects.errors += 1;
      result.warnings.push(`[project ${p.id}] create failed: ${errMsg(err)}`);
    }
  }
  if (!dryRun) saveLedger(ledgerPath, ledger);

  // ── Tasks (remap projectId) ────────────────────────────────────────────
  result.tasks.read = tasks.length;
  for (const t of tasks) {
    if (ledger.tasks[t.id]) {
      result.tasks.skipped += 1;
      continue;
    }
    if (dryRun) {
      if (resolvesToProject(t.projectId)) {
        result.plan.push(`[task] create "${t.title}" (json id ${t.id}, project ${t.projectId})`);
        result.tasks.migrated += 1;
      } else {
        result.plan.push(
          `[task] SKIP "${t.title}" (json id ${t.id}) — orphan, project ${t.projectId} not found in projects.json`,
        );
        result.tasks.errors += 1;
      }
      continue;
    }
    const apiProjectId = ledger.projects[t.projectId];
    if (!apiProjectId) {
      result.tasks.errors += 1;
      result.warnings.push(
        `[task ${t.id}] skipped — parent project ${t.projectId} not migrated (run projects first, or it is an orphan)`,
      );
      continue;
    }
    try {
      const created = await opts.adapter!.createTask({
        projectId: apiProjectId,
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        assignee: t.assignee,
        estimatedHours: t.estimatedHours,
        actualHours: t.actualHours,
        dependencies: t.dependencies,
      });
      ledger.tasks[t.id] = created.id;
      result.tasks.migrated += 1;
    } catch (err) {
      result.tasks.errors += 1;
      result.warnings.push(`[task ${t.id}] create failed: ${errMsg(err)}`);
    }
  }
  if (!dryRun) saveLedger(ledgerPath, ledger);

  // ── EVM (remap projectId; natural key = projectId:date, no id in JSON) ──
  result.evm.read = evmData.length;
  for (const e of evmData) {
    const key = `${e.projectId}:${e.date}`;
    if (ledger.evm[key]) {
      result.evm.skipped += 1;
      continue;
    }
    if (dryRun) {
      if (resolvesToProject(e.projectId)) {
        result.plan.push(`[evm] record ${e.date} for project ${e.projectId}`);
        result.evm.migrated += 1;
      } else {
        result.plan.push(`[evm] SKIP ${e.date} — orphan, project ${e.projectId} not found in projects.json`);
        result.evm.errors += 1;
      }
      continue;
    }
    const apiProjectId = ledger.projects[e.projectId];
    if (!apiProjectId) {
      result.evm.errors += 1;
      result.warnings.push(`[evm ${key}] skipped — parent project ${e.projectId} not migrated`);
      continue;
    }
    try {
      await opts.adapter!.recordEVM({ ...e, projectId: apiProjectId });
      ledger.evm[key] = true;
      result.evm.migrated += 1;
    } catch (err) {
      result.evm.errors += 1;
      result.warnings.push(
        `[evm ${key}] record failed: ${errMsg(err)} (see README: POST /api/evm/record not implemented yet)`,
      );
    }
  }
  if (!dryRun) saveLedger(ledgerPath, ledger);

  return result;
}

// ── CLI wiring ─────────────────────────────────────────────────────────────

export interface CliArgs {
  dir: string;
  ledgerPath?: string;
  apply: boolean;
  help: boolean;
}

export function parseArgs(argv: string[]): CliArgs {
  let dir = DEFAULT_PM_DIR;
  let ledgerPath: string | undefined;
  let apply = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dir') {
      dir = argv[++i] ?? dir;
    } else if (arg === '--ledger') {
      ledgerPath = argv[++i];
    } else if (arg === '--apply') {
      apply = true;
    } else if (arg === '--dry-run') {
      apply = false; // explicit no-op: dry-run is already the default
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }
  return { dir, ledgerPath, apply, help };
}

const HELP = `Usage: pm-backfill [options]

One-time backfill: JSON storage (~/.freeclaude/pm/*.json, or --dir) into the
api backend (CeoclawApiAdapter -> CEOClaw REST -> Postgres). Safe to re-run —
a local ledger (<dir>/.pm-backfill-ledger.json by default) tracks what already
migrated by json id, since the api mints its own ids on create.

Options:
  --dir <path>      JSON source dir (default: ${DEFAULT_PM_DIR})
  --ledger <path>   idempotency ledger file (default: <dir>/.pm-backfill-ledger.json)
  --apply           write to the api backend (default: dry-run, prints plan only)
  --dry-run         explicit no-op, this is the default
  --help, -h        show this help

Requires CEOCLAW_API_URL / CEOCLAW_API_KEY / CEOCLAW_WORKSPACE_ID env vars when
--apply is set (same as CeoclawApiAdapter). Not run against live data yet —
see packages/pm-mcp-core README "Migration status" before using --apply.
`;

function printReport(result: BackfillResult): void {
  const verb = result.dryRun ? 'planned' : 'migrated';
  const line = (label: string, c: BackfillCounts) =>
    `  ${label}: read=${c.read} ${verb}=${c.migrated} skipped=${c.skipped} errors=${c.errors}`;

  console.log(
    result.dryRun
      ? `[pm-backfill] DRY RUN — nothing written. Ledger: ${result.ledgerPath}`
      : `[pm-backfill] APPLY — ledger: ${result.ledgerPath}`,
  );
  console.log(line('projects', result.projects));
  console.log(line('tasks', result.tasks));
  console.log(line('evm', result.evm));

  if (result.plan.length > 0) {
    console.log('\nPlan:');
    for (const item of result.plan) console.log(`  ${item}`);
  }
  if (result.warnings.length > 0) {
    console.log('\nWarnings:');
    for (const w of result.warnings) console.log(`  ${w}`);
  }
  if (result.dryRun) {
    console.log('\nDry run only — re-run with --apply to write to the api backend.');
  }
}

async function main(argv: string[]): Promise<number> {
  try {
    const args = parseArgs(argv);
    if (args.help) {
      console.log(HELP);
      return 0;
    }

    // Dry-run must never require api credentials or touch the network —
    // only construct the real adapter (which reads CEOCLAW_* env / throws if
    // missing) when actually applying.
    const adapter = args.apply ? new CeoclawApiAdapter() : undefined;

    const result = await runBackfill({
      dir: args.dir,
      ledgerPath: args.ledgerPath,
      apply: args.apply,
      adapter,
    });

    printReport(result);
    const totalErrors = result.projects.errors + result.tasks.errors + result.evm.errors;
    return totalErrors > 0 ? 1 : 0;
  } catch (error) {
    console.error(`pm-backfill: ${errMsg(error)}`);
    return 1;
  }
}

const isDirectRun =
  typeof process !== 'undefined' &&
  !!process.argv[1] &&
  (process.argv[1].endsWith('/backfill.ts') || process.argv[1].endsWith('/backfill.js'));

if (isDirectRun) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
