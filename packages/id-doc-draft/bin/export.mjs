#!/usr/bin/env node
// CLI: video-fact events + plan tasks -> КС-6а draft (.xlsx and/or .md).
//
// Usage:
//   node bin/export.mjs <events.json> <tasks.json> [options]
//
// Options:
//   --xlsx <path>       write КС-6а as a real .xlsx workbook (exceljs)
//   --md <path>         write КС-6а + shift summary as markdown
//   --estimates <path>  optional EstimateMap JSON (position.code -> {volume, basis})
//   --object <name>     "Объект" header field (xlsx only) — else placeholder
//   --performer <name>  "Исполнитель" header field (xlsx only) — else placeholder
//   --shift-id <id>     override the derived shift id
//   --fixtures          ignore <events.json>/<tasks.json> and use the bundled demo fixtures
//
// If neither --xlsx nor --md is given, a one-line summary is printed to stdout and nothing
// is written to disk.
//
// THE LAW (see src/types.ts / ks6a-draft.ts) is enforced by the library, not this script:
// volume_source is never 'auto', every row keeps requires_human=true. This CLI is a thin
// argv/IO wrapper — it does not touch that logic.
//
// Note on how this file runs the TypeScript library: this package's public entry point
// (src/index.ts) is TypeScript. Plain `node` cannot import .ts files, so this script imports
// the compiled dist/ output, building it on first use if missing (`npm run build` under the
// hood — same command CI uses). Run `npm run build` yourself first if you'd rather control
// when that happens.

import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const packageRoot = path.resolve(path.dirname(__filename), '..');
const distIndex = path.join(packageRoot, 'dist', 'index.js');

function printUsageAndExit(code) {
  console.error(
    [
      'Usage: node bin/export.mjs <events.json> <tasks.json> [options]',
      '',
      'Options:',
      '  --xlsx <path>       write КС-6а as .xlsx',
      '  --md <path>         write КС-6а + shift summary as markdown',
      '  --estimates <path>  optional EstimateMap JSON',
      '  --object <name>     "Объект" header field (xlsx only)',
      '  --performer <name>  "Исполнитель" header field (xlsx only)',
      '  --shift-id <id>     override the derived shift id',
      '  --fixtures          use the bundled demo fixtures instead of file args',
      '',
      'At least one of --xlsx / --md is required (otherwise this only prints a summary).'
    ].join('\n')
  );
  process.exit(code);
}

function parseArgs(argv) {
  const positional = [];
  const opts = { xlsx: null, md: null, estimates: null, object: null, performer: null, shiftId: null, fixtures: false };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--xlsx':
        opts.xlsx = argv[++i];
        break;
      case '--md':
        opts.md = argv[++i];
        break;
      case '--estimates':
        opts.estimates = argv[++i];
        break;
      case '--object':
        opts.object = argv[++i];
        break;
      case '--performer':
        opts.performer = argv[++i];
        break;
      case '--shift-id':
        opts.shiftId = argv[++i];
        break;
      case '--fixtures':
        opts.fixtures = true;
        break;
      case '-h':
      case '--help':
        printUsageAndExit(0);
        break;
      default:
        positional.push(arg);
    }
  }

  return { positional, opts };
}

function ensureBuilt() {
  if (existsSync(distIndex)) return;
  console.error('[export.mjs] dist/ not found — building once (npm run build)...');
  // `npx` walks up node_modules/.bin from cwd, so this resolves typescript whether it's
  // installed locally in this workspace package or hoisted to the monorepo root.
  const build = spawnSync('npx', ['--no-install', 'tsc', '--build'], { cwd: packageRoot, stdio: 'inherit' });
  if (build.status !== 0) {
    console.error('[export.mjs] build failed — run `npm run build` in packages/id-doc-draft manually.');
    process.exit(1);
  }
  const postbuild = spawnSync(process.execPath, [path.join(packageRoot, 'scripts', 'postbuild.mjs')], {
    cwd: packageRoot,
    stdio: 'inherit'
  });
  if (postbuild.status !== 0) {
    console.error('[export.mjs] postbuild step failed.');
    process.exit(1);
  }
  if (!existsSync(distIndex)) {
    console.error(`[export.mjs] build ran but ${distIndex} is still missing.`);
    process.exit(1);
  }
}

async function readJson(filePath, label) {
  let raw;
  try {
    raw = await readFile(filePath, 'utf8');
  } catch (err) {
    console.error(`[export.mjs] cannot read ${label} at ${filePath}: ${err.message}`);
    process.exit(1);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    console.error(`[export.mjs] ${label} at ${filePath} is not valid JSON: ${err.message}`);
    process.exit(1);
  }
}

async function main() {
  const { positional, opts } = parseArgs(process.argv.slice(2));

  ensureBuilt();
  const lib = await import(pathToFileURL(distIndex).href);

  let events;
  let tasks;

  if (opts.fixtures) {
    events = lib.shiftEvents;
    tasks = lib.planTasks;
  } else {
    if (positional.length < 2) {
      console.error('[export.mjs] missing <events.json> and/or <tasks.json>.\n');
      printUsageAndExit(1);
    }
    const [eventsPath, tasksPath] = positional;
    events = await readJson(eventsPath, 'events.json');
    tasks = await readJson(tasksPath, 'tasks.json');
    if (!Array.isArray(events)) {
      console.error('[export.mjs] events.json must be a JSON array of VideoFactEvent.');
      process.exit(1);
    }
    if (!Array.isArray(tasks)) {
      console.error('[export.mjs] tasks.json must be a JSON array of PlanTask.');
      process.exit(1);
    }
  }

  let estimates;
  if (opts.estimates) {
    estimates = await readJson(opts.estimates, 'estimates.json');
  }

  const draft = lib.buildShiftDraft(events, tasks, opts.shiftId ? { shiftId: opts.shiftId } : undefined);
  const rows = lib.buildKs6aRows(draft, estimates ? { estimates } : undefined);

  console.log(
    `[export.mjs] shift=${draft.shift_id} events=${draft.events_count} rows=${rows.length} ` +
      `human_gated=${lib.isFullyHumanGated(rows)}`
  );

  if (!opts.xlsx && !opts.md) {
    console.log('[export.mjs] no --xlsx/--md given — nothing written. (This was a dry run.)');
    return;
  }

  if (opts.xlsx) {
    const buffer = await lib.renderKs6aXlsx(rows, draft, {
      objectName: opts.object ?? undefined,
      performer: opts.performer ?? undefined
    });
    await mkdir(path.dirname(path.resolve(opts.xlsx)), { recursive: true });
    await writeFile(opts.xlsx, buffer);
    console.log(`[export.mjs] wrote ${opts.xlsx} (${buffer.length} bytes)`);
  }

  if (opts.md) {
    const md = `${lib.renderShiftDraftMarkdown(draft)}\n\n${lib.renderKs6aMarkdown(rows)}\n`;
    await mkdir(path.dirname(path.resolve(opts.md)), { recursive: true });
    await writeFile(opts.md, md, 'utf8');
    console.log(`[export.mjs] wrote ${opts.md} (${Buffer.byteLength(md, 'utf8')} bytes)`);
  }
}

main().catch(err => {
  console.error('[export.mjs] fatal:', err);
  process.exit(1);
});
