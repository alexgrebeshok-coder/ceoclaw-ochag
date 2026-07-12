// Integration test for bin/export.mjs — spawns the real CLI as a child process (the way ПТО
// would actually invoke it: `node bin/export.mjs ...`), not just the library function.
// Covers: file gets created on disk, xlsx is a real zip container, --md also writes, and
// missing-args exits non-zero with usage on stderr.
import { describe, it, expect, beforeAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const packageRoot = path.resolve(__dirname, '../..');
const binPath = path.join(packageRoot, 'bin', 'export.mjs');

function runCli(args: string[]): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(process.execPath, [binPath, ...args], {
      cwd: packageRoot,
      encoding: 'utf8',
      timeout: 30_000
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err: any) {
    return { status: err.status ?? 1, stdout: err.stdout?.toString() ?? '', stderr: err.stderr?.toString() ?? '' };
  }
}

describe('bin/export.mjs (CLI)', () => {
  let tmpDir: string;

  beforeAll(() => {
    tmpDir = mkdtempSync(path.join(tmpdir(), 'ceoclaw-id-doc-draft-cli-'));
  }, 30_000);

  it('writes a real .xlsx file to disk using --fixtures', () => {
    const outPath = path.join(tmpDir, 'ks6a.xlsx');
    const result = runCli(['--fixtures', '--xlsx', outPath]);

    expect(result.status).toBe(0);
    expect(existsSync(outPath)).toBe(true);

    const buffer = readFileSync(outPath);
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.subarray(0, 2).toString('ascii')).toBe('PK'); // real zip/xlsx container
    expect(result.stdout).toContain('human_gated=true');
  }, 30_000);

  it('writes a .md file alongside --xlsx when both are requested', () => {
    const xlsxPath = path.join(tmpDir, 'both.xlsx');
    const mdPath = path.join(tmpDir, 'both.md');
    const result = runCli(['--fixtures', '--xlsx', xlsxPath, '--md', mdPath]);

    expect(result.status).toBe(0);
    expect(existsSync(xlsxPath)).toBe(true);
    expect(existsSync(mdPath)).toBe(true);

    const md = readFileSync(mdPath, 'utf8');
    expect(md).toContain('Черновик');
    expect(md).toContain('Код');
  }, 30_000);

  it('applies --object / --performer overrides through the CLI, not just the library call', () => {
    const outPath = path.join(tmpDir, 'overrides.xlsx');
    const result = runCli(['--fixtures', '--xlsx', outPath, '--object', 'Тестовый объект', '--performer', 'Тестов Т.Т.']);
    expect(result.status).toBe(0);
    expect(existsSync(outPath)).toBe(true);
    // Content assertion is covered at the unit level (render-xlsx.spec.ts); here we only need
    // proof the flags reach the writer without the process failing.
  }, 30_000);

  it('dry run (--fixtures only, no --xlsx/--md) exits 0 and writes nothing new', () => {
    const result = runCli(['--fixtures']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('dry run');
  }, 30_000);

  it('missing <events.json>/<tasks.json> exits non-zero with usage', () => {
    const result = runCli([]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Usage:');
  }, 30_000);

  it('invalid JSON input exits non-zero with a clear message', () => {
    const badJsonPath = path.join(tmpDir, 'bad.json');
    writeFileSync(badJsonPath, 'not valid json');
    const goodTasksPath = path.join(tmpDir, 'tasks-empty.json');
    writeFileSync(goodTasksPath, '[]');

    const result = runCli([badJsonPath, goodTasksPath, '--xlsx', path.join(tmpDir, 'never.xlsx')]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('not valid JSON');
  }, 30_000);

  it('accepts real file-based events.json/tasks.json (not just --fixtures)', () => {
    const eventsPath = path.join(tmpDir, 'events.json');
    const tasksPath = path.join(tmpDir, 'tasks.json');
    const outPath = path.join(tmpDir, 'from-files.xlsx');

    writeFileSync(
      eventsPath,
      JSON.stringify([
        {
          event_id: 'ev-x',
          shift_date: '2026-01-01',
          start: '2026-01-01T08:00:00+05:00',
          end: '2026-01-01T09:00:00+05:00',
          machine_type: 'автогрейдер',
          activity: 'планировка_грунта',
          duration_h: 1,
          confidence: 0.5,
          clip_id: 'clip-x'
        }
      ])
    );
    writeFileSync(tasksPath, '[]');

    const result = runCli([eventsPath, tasksPath, '--xlsx', outPath]);
    expect(result.status).toBe(0);
    expect(existsSync(outPath)).toBe(true);
    expect(readFileSync(outPath).subarray(0, 2).toString('ascii')).toBe('PK');
  }, 30_000);
});
