/**
 * @ceoclaw/pm-mcp-core — pm-backfill CLI tests
 *
 * Mock adapter only — never hits live API/network. Covers:
 * - dry-run plan correctness from a json fixture (incl. orphan task detection)
 * - apply against a mock adapter + idempotent re-run (no duplicate creates)
 * - projectId remap (json id -> api id) flowing from projects into tasks/evm
 * - per-record error isolation (one failing evm record doesn't abort the run)
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync, rmSync } from 'node:fs';

import { parseArgs, runBackfill } from '../cli/backfill.js';
import { writeJSON, readJSON } from '../json-file-adapter.js';
import { calculateEVM } from '../evm.js';
import type { StorageAdapter } from '../contract.js';
import type {
  Project,
  Task,
  EVMData,
  EVMetrics,
  EnrichedProject,
  PMStatus,
  ProjectCreateInput,
  TaskCreateInput,
  TaskUpdateInput,
} from '../types.js';

// ── Mock StorageAdapter (in-memory, mints its own ids like the real api) ────

class MockAdapter implements StorageAdapter {
  projects: Project[] = [];
  tasks: Task[] = [];
  evmRecords: EVMData[] = [];
  failRecordEvm = false;
  private seq = 0;

  async createProject(input: ProjectCreateInput): Promise<Project> {
    const project: Project = {
      id: `api-proj-${++this.seq}`,
      name: input.name,
      description: input.description ?? '',
      status: input.status ?? 'planning',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      budget: input.budget ?? 0,
      currency: input.currency ?? 'RUB',
    };
    this.projects.push(project);
    return project;
  }

  async listProjects(): Promise<(Project | EnrichedProject)[]> {
    return this.projects;
  }

  async getProject(id: string): Promise<Project | null> {
    return this.projects.find((p) => p.id === id) ?? null;
  }

  async createTask(input: TaskCreateInput): Promise<Task> {
    const task: Task = {
      id: `api-task-${++this.seq}`,
      projectId: input.projectId,
      title: input.title,
      description: input.description ?? '',
      status: input.status ?? 'todo',
      priority: input.priority ?? 'medium',
      assignee: input.assignee,
      estimatedHours: input.estimatedHours ?? 0,
      actualHours: input.actualHours ?? 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.tasks.push(task);
    return task;
  }

  async updateTask(_input: TaskUpdateInput): Promise<Task | null> {
    throw new Error('not used by backfill');
  }

  async getTask(id: string): Promise<Task | null> {
    return this.tasks.find((t) => t.id === id) ?? null;
  }

  async listTasks(projectId: string): Promise<Task[]> {
    return this.tasks.filter((t) => t.projectId === projectId);
  }

  async recordEVM(data: EVMData): Promise<EVMetrics> {
    if (this.failRecordEvm) {
      throw new Error('API request failed: 404 Not Found - /api/evm/record does not exist');
    }
    this.evmRecords.push(data);
    return calculateEVM(data.bac, data.pv, data.ev, data.ac);
  }

  async getEVM(): ReturnType<StorageAdapter['getEVM']> {
    return null;
  }

  async getStatus(): Promise<PMStatus> {
    throw new Error('not used by backfill');
  }
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

function seedFixtures(dir: string): { projects: Project[]; tasks: Task[]; evm: EVMData[] } {
  const projects: Project[] = [
    {
      id: 'json-proj-1',
      name: 'Дунит: переработка',
      description: 'test',
      status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      budget: 100000,
      currency: 'RUB',
    },
  ];
  const tasks: Task[] = [
    {
      id: 'json-task-1',
      projectId: 'json-proj-1',
      title: 'Смонтировать линию',
      description: '',
      status: 'in-progress',
      priority: 'high',
      estimatedHours: 40,
      actualHours: 12,
      createdAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'json-task-orphan',
      projectId: 'json-proj-missing',
      title: 'Orphan task',
      description: '',
      status: 'todo',
      priority: 'medium',
      estimatedHours: 5,
      actualHours: 0,
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
    },
  ];
  const evm: EVMData[] = [{ projectId: 'json-proj-1', date: '2026-01-15', pv: 1000, ev: 900, ac: 950, bac: 100000 }];

  writeJSON('projects.json', projects, dir);
  writeJSON('tasks.json', tasks, dir);
  writeJSON('evm.json', evm, dir);

  return { projects, tasks, evm };
}

describe('pm-backfill', () => {
  const dir = join(tmpdir(), `pm-backfill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  beforeEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('parseArgs: dry-run by default, --apply flips it, --dir/--ledger read values', () => {
    expect(parseArgs([]).apply).toBe(false);
    expect(parseArgs(['--apply']).apply).toBe(true);
    expect(parseArgs(['--apply', '--dry-run']).apply).toBe(false);
    const args = parseArgs(['--dir', '/tmp/x', '--ledger', '/tmp/x/ledger.json']);
    expect(args.dir).toBe('/tmp/x');
    expect(args.ledgerPath).toBe('/tmp/x/ledger.json');
    expect(parseArgs(['--help']).help).toBe(true);
  });

  it('dry-run: plans creates, flags the orphan task/evm, never writes a ledger', async () => {
    seedFixtures(dir);

    const result = await runBackfill({ dir, apply: false });

    expect(result.dryRun).toBe(true);
    expect(result.projects).toEqual({ read: 1, migrated: 1, skipped: 0, errors: 0 });
    // orphan task references a project not present in projects.json -> counted as an error, not silently migrated
    expect(result.tasks).toEqual({ read: 2, migrated: 1, skipped: 0, errors: 1 });
    expect(result.evm).toEqual({ read: 1, migrated: 1, skipped: 0, errors: 0 });

    expect(result.plan.some((line) => line.includes('create "Дунит: переработка"'))).toBe(true);
    expect(result.plan.some((line) => line.includes('SKIP "Orphan task"') && line.includes('orphan'))).toBe(true);

    // dry-run must be side-effect-free: no ledger file on disk
    expect(existsSync(result.ledgerPath)).toBe(false);
  });

  it('apply: migrates via mock adapter, remaps projectId json->api, then re-run is idempotent', async () => {
    seedFixtures(dir);
    const adapter = new MockAdapter();

    const first = await runBackfill({ dir, apply: true, adapter });

    expect(first.projects).toEqual({ read: 1, migrated: 1, skipped: 0, errors: 0 });
    expect(first.tasks).toEqual({ read: 2, migrated: 1, skipped: 0, errors: 1 }); // orphan still errors, not migrated
    expect(first.evm).toEqual({ read: 1, migrated: 1, skipped: 0, errors: 0 });

    expect(adapter.projects).toHaveLength(1);
    expect(adapter.tasks).toHaveLength(1);
    expect(adapter.evmRecords).toHaveLength(1);

    // projectId on the created task/evm must be the NEW api id, not the old json id
    const apiProjectId = adapter.projects[0]!.id;
    expect(adapter.tasks[0]!.projectId).toBe(apiProjectId);
    expect(adapter.evmRecords[0]!.projectId).toBe(apiProjectId);
    expect(apiProjectId).not.toBe('json-proj-1');

    // ledger persisted to disk with the json->api mapping
    expect(existsSync(first.ledgerPath)).toBe(true);
    const ledger = readJSON<{ projects: Record<string, string> }>(
      first.ledgerPath.split('/').pop()!,
      { projects: {} },
      dir,
    );
    expect(ledger.projects['json-proj-1']).toBe(apiProjectId);

    // re-run against the same dir/ledger/adapter: nothing new created
    const second = await runBackfill({ dir, apply: true, adapter });

    expect(second.projects).toEqual({ read: 1, migrated: 0, skipped: 1, errors: 0 });
    expect(second.tasks).toEqual({ read: 2, migrated: 0, skipped: 1, errors: 1 }); // orphan re-detected, still not in ledger
    expect(second.evm).toEqual({ read: 1, migrated: 0, skipped: 1, errors: 0 });

    expect(adapter.projects).toHaveLength(1); // no duplicate
    expect(adapter.tasks).toHaveLength(1);
    expect(adapter.evmRecords).toHaveLength(1);
  });

  it('apply without an adapter throws (no silent no-op)', async () => {
    seedFixtures(dir);
    await expect(runBackfill({ dir, apply: true })).rejects.toThrow(/adapter is required/);
  });

  it('a failing evm record is isolated: counted as an error, projects/tasks still migrate', async () => {
    seedFixtures(dir);
    const adapter = new MockAdapter();
    adapter.failRecordEvm = true; // simulates live /api/evm/record not existing yet (see README)

    const result = await runBackfill({ dir, apply: true, adapter });

    expect(result.projects.migrated).toBe(1);
    expect(result.tasks.migrated).toBe(1);
    expect(result.evm).toEqual({ read: 1, migrated: 0, skipped: 0, errors: 1 });
    expect(result.warnings.some((w) => w.includes('/api/evm/record'))).toBe(true);
  });
});
