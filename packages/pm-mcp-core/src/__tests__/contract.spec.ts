/**
 * @ceoclaw/pm-mcp-core — Contract tests
 *
 * One suite runs against both adapters:
 * - JsonFileAdapter — real temp-dir fs
 * - CeoclawApiAdapter — in-memory mock REST (never hits live API)
 *
 * Covers both id and taskId update contracts.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rmSync } from 'node:fs';

import { JsonFileAdapter } from '../json-file-adapter.js';
import { CeoclawApiAdapter } from '../api-adapter.js';
import type { StorageAdapter } from '../contract.js';
import { genId } from '../ids.js';

// ── In-memory mock REST for CeoclawApiAdapter ────────────────────────────────

type MockProject = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  direction: string;
  priority: string;
  start: string;
  end: string;
  budgetPlan: number | null;
  budgetFact: number;
  progress: number;
  health: string;
  location: string | null;
  createdAt: string;
  updatedAt: string;
};

type MockTask = {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueDate: string;
  estimatedHours: number | null;
  actualCost: number;
  assigneeId: string | null;
  assignee?: { id: string; name: string; initials: string | null } | null;
};

type MockEvm = {
  projectId: string;
  date: string;
  pv: number;
  ev: number;
  ac: number;
  bac: number;
};

function createMockApiState() {
  const projects: MockProject[] = [];
  const tasks: MockTask[] = [];
  const snapshots: MockEvm[] = [];

  return {
    projects,
    tasks,
    snapshots,
    handle(url: string, init?: RequestInit): Response {
      const method = (init?.method ?? 'GET').toUpperCase();
      const path = url.replace(/^https?:\/\/[^/]+/, '');
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

      // POST /api/projects
      if (method === 'POST' && path === '/api/projects') {
        const now = new Date().toISOString();
        const p: MockProject = {
          id: genId(),
          name: String(body.name ?? ''),
          description: (body.description as string) ?? null,
          status: String(body.status ?? 'planning'),
          direction: String(body.direction ?? 'construction'),
          priority: String(body.priority ?? 'medium'),
          start: String(body.start ?? now.slice(0, 10)),
          end: String(body.end ?? now.slice(0, 10)),
          budgetPlan: Number(body.budgetPlan ?? 0),
          budgetFact: Number(body.budgetFact ?? 0),
          progress: Number(body.progress ?? 0),
          health: String(body.health ?? 'good'),
          location: (body.location as string) ?? null,
          createdAt: now,
          updatedAt: now,
        };
        projects.push(p);
        return json(p);
      }

      // GET /api/projects?includeTasks=
      if (method === 'GET' && path.startsWith('/api/projects')) {
        if (path.startsWith('/api/projects/') && path !== '/api/projects') {
          const id = path.slice('/api/projects/'.length).split('?')[0]!;
          const p = projects.find((x) => x.id === id);
          if (!p) return json({ error: 'not found' }, 404);
          return json(p);
        }
        return json({ projects: [...projects] });
      }

      // POST /api/tasks
      if (method === 'POST' && path === '/api/tasks') {
        const t: MockTask = {
          id: genId(),
          projectId: String(body.projectId ?? ''),
          title: String(body.title ?? ''),
          description: (body.description as string) ?? null,
          status: String(body.status ?? 'todo'),
          priority: String(body.priority ?? 'medium'),
          dueDate: String(body.dueDate ?? new Date().toISOString().slice(0, 10)),
          estimatedHours: body.estimatedHours != null ? Number(body.estimatedHours) : 0,
          actualCost: body.actualCost != null ? Number(body.actualCost) : 0,
          assigneeId: (body.assigneeId as string) ?? null,
          assignee: body.assigneeId
            ? { id: String(body.assigneeId), name: 'Mock', initials: 'M' }
            : null,
        };
        tasks.push(t);
        return json(t);
      }

      // PATCH /api/tasks/:id
      if (method === 'PATCH' && path.startsWith('/api/tasks/')) {
        const id = path.slice('/api/tasks/'.length);
        const idx = tasks.findIndex((t) => t.id === id);
        if (idx === -1) return json({ error: 'not found' }, 404);
        const t = { ...tasks[idx]! };
        if (body.title !== undefined) t.title = String(body.title);
        if (body.description !== undefined) t.description = String(body.description);
        if (body.status !== undefined) t.status = String(body.status);
        if (body.priority !== undefined) t.priority = String(body.priority);
        if (body.estimatedHours !== undefined) t.estimatedHours = Number(body.estimatedHours);
        if (body.actualCost !== undefined) t.actualCost = Number(body.actualCost);
        tasks[idx] = t;
        return json(t);
      }

      // GET /api/tasks/:id or list
      if (method === 'GET' && path.startsWith('/api/tasks')) {
        if (path.startsWith('/api/tasks/') && !path.includes('?')) {
          const id = path.slice('/api/tasks/'.length);
          const t = tasks.find((x) => x.id === id);
          if (!t) return json({ error: 'not found' }, 404);
          return json(t);
        }
        const qs = path.includes('?') ? new URLSearchParams(path.split('?')[1]) : null;
        let filtered = [...tasks];
        if (qs?.get('projectId')) {
          filtered = filtered.filter((t) => t.projectId === qs.get('projectId'));
        }
        if (qs?.get('status')) {
          filtered = filtered.filter((t) => t.status === qs.get('status'));
        }
        return json({ tasks: filtered });
      }

      // POST /api/evm/record
      if (method === 'POST' && path === '/api/evm/record') {
        const snap: MockEvm = {
          projectId: String(body.projectId ?? ''),
          date: String(body.date ?? new Date().toISOString().slice(0, 10)),
          pv: Number(body.pv ?? 0),
          ev: Number(body.ev ?? 0),
          ac: Number(body.ac ?? 0),
          bac: Number(body.bac ?? 0),
        };
        snapshots.push(snap);
        return json({ ok: true, snapshot: snap });
      }

      // GET /api/evm
      if (method === 'GET' && path.startsWith('/api/evm')) {
        const qs = path.includes('?') ? new URLSearchParams(path.split('?')[1]) : null;
        let filtered = [...snapshots];
        if (qs?.get('projectId')) {
          filtered = filtered.filter((s) => s.projectId === qs.get('projectId'));
        }
        filtered.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        return json({ snapshots: filtered });
      }

      return json({ error: `unhandled ${method} ${path}` }, 500);
    },
    reset() {
      projects.length = 0;
      tasks.length = 0;
      snapshots.length = 0;
    },
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// ── Suite ────────────────────────────────────────────────────────────────────

describe('StorageAdapter contract tests', () => {
  const jsonDir = join(tmpdir(), `pm-contract-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const mockApi = createMockApiState();
  let fetchSpy: ReturnType<typeof vi.spyOn> | undefined;

  const cases: Array<{ name: string; create: () => StorageAdapter; isApi: boolean }> = [
    {
      name: 'JsonFileAdapter',
      create: () => new JsonFileAdapter({ dir: jsonDir }),
      isApi: false,
    },
    {
      name: 'CeoclawApiAdapter (mocked REST)',
      create: () =>
        new CeoclawApiAdapter({
          apiUrl: 'http://test.local',
          apiKey: 'test-key',
          workspaceId: 'test-workspace',
          defaultDirection: 'construction',
        }),
      isApi: true,
    },
  ];

  beforeEach(() => {
    mockApi.reset();
    // Fresh json dir per test would be heavy; wipe files via re-create adapter on same dir
    // and for API mock — reset store above.
    try {
      rmSync(jsonDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
      return mockApi.handle(url, init);
    });
  });

  afterEach(() => {
    fetchSpy?.mockRestore();
  });

  afterAll(() => {
    try {
      rmSync(jsonDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  for (const { name, create, isApi } of cases) {
    describe(name, () => {
      let adapter: StorageAdapter;

      beforeEach(() => {
        adapter = create();
      });

      describe('projects', () => {
        it('should create a project', async () => {
          const project = await adapter.createProject({
            name: 'Test Project',
            description: 'Test description',
            budget: 100000,
            currency: 'RUB',
            status: 'planning',
          });

          expect(project).toBeDefined();
          expect(project.id).toBeTruthy();
          expect(project.name).toBe('Test Project');
          expect(project.description).toBe('Test description');
          expect(project.budget).toBe(100000);
          // API adapter defaults currency to RUB (PG has no currency field)
          expect(project.currency).toBe('RUB');
          expect(project.status).toBe('planning');
        });

        it('should list projects and see created project', async () => {
          await adapter.createProject({ name: 'List Test Project' });
          const projects = await adapter.listProjects();

          expect(Array.isArray(projects)).toBe(true);
          expect(projects.length).toBeGreaterThan(0);
          expect(projects[0]).toHaveProperty('id');
          expect(projects[0]).toHaveProperty('name');
        });

        it('should enrich projects with task counts (json only fully; api may partial)', async () => {
          const project = await adapter.createProject({ name: 'Enrich Test' });
          await adapter.createTask({
            projectId: project.id,
            title: 'Test Task 1',
            status: 'done',
          });
          await adapter.createTask({
            projectId: project.id,
            title: 'Test Task 2',
            status: 'todo',
          });

          const enriched = await adapter.listProjects(true);
          expect(enriched.length).toBeGreaterThan(0);

          if (!isApi) {
            const ep = enriched.find((p) => p.id === project.id) as {
              taskCount?: number;
              doneTasks?: number;
            };
            expect(ep?.taskCount).toBe(2);
            expect(ep?.doneTasks).toBe(1);
          }
        });
      });

      describe('tasks', () => {
        it('should create a task', async () => {
          const project = await adapter.createProject({ name: 'Task Test Project' });
          const task = await adapter.createTask({
            projectId: project.id,
            title: 'Test Task',
            description: 'Test description',
            priority: 'high',
            estimatedHours: 8,
            assignee: 'John Doe',
          });

          expect(task).toBeDefined();
          expect(task.id).toBeTruthy();
          expect(task.title).toBe('Test Task');
          expect(task.projectId).toBe(project.id);
          expect(task.priority).toBe('high');
          expect(task.estimatedHours).toBe(8);
        });

        it('should forward actualHours on create (regression: was dropped from POST body)', async () => {
          const project = await adapter.createProject({ name: 'ActualHours Test Project' });
          const task = await adapter.createTask({
            projectId: project.id,
            title: 'Task w/ actual hours',
            estimatedHours: 10,
            actualHours: 3,
          });

          expect(task.actualHours).toBe(3);
        });

        it('should update task by id (JSON contract)', async () => {
          const project = await adapter.createProject({ name: 'Update Test Project' });
          const task = await adapter.createTask({
            projectId: project.id,
            title: 'Original Title',
            status: 'todo',
          });

          const updated = await adapter.updateTask({
            id: task.id,
            title: 'Updated Title',
            status: 'in-progress',
            actualHours: 4,
          });

          expect(updated).toBeDefined();
          expect(updated?.title).toBe('Updated Title');
          expect(updated?.status).toBe('in-progress');
          expect(updated?.actualHours).toBe(4);
        });

        it('should update task by taskId (in-process contract)', async () => {
          const project = await adapter.createProject({ name: 'TaskId Test Project' });
          const task = await adapter.createTask({
            projectId: project.id,
            title: 'TaskId Test',
            status: 'todo',
          });

          const updated = await adapter.updateTask({
            taskId: task.id,
            status: 'done',
          });

          expect(updated).toBeDefined();
          expect(updated?.status).toBe('done');
        });

        it('should list tasks for a project', async () => {
          const project = await adapter.createProject({ name: 'List Tasks Project' });
          await adapter.createTask({ projectId: project.id, title: 'Task 1' });
          await adapter.createTask({ projectId: project.id, title: 'Task 2' });

          const tasks = await adapter.listTasks(project.id);
          expect(Array.isArray(tasks)).toBe(true);
          expect(tasks.length).toBe(2);
        });

        it('should filter tasks by status', async () => {
          const project = await adapter.createProject({ name: 'Filter Tasks Project' });
          await adapter.createTask({ projectId: project.id, title: 'Task 1', status: 'done' });
          await adapter.createTask({ projectId: project.id, title: 'Task 2', status: 'todo' });

          const doneTasks = await adapter.listTasks(project.id, { status: 'done' });
          expect(doneTasks.length).toBe(1);
          expect(doneTasks[0]!.status).toBe('done');
        });
      });

      describe('EVM', () => {
        it('should record EVM data and return metrics', async () => {
          const project = await adapter.createProject({
            name: 'EVM Test Project',
            budget: 100000,
          });

          const metrics = await adapter.recordEVM({
            projectId: project.id,
            date: '2026-07-11',
            pv: 50000,
            ev: 45000,
            ac: 48000,
            bac: 100000,
          });

          expect(metrics).toBeDefined();
          expect(metrics.cv).toBe(-3000);
          expect(metrics.cpi).toBeCloseTo(0.9375);
          expect(metrics.spi).toBeCloseTo(0.9);
          expect(metrics).toHaveProperty('health');
        });

        it('should get latest EVM metrics', async () => {
          const project = await adapter.createProject({
            name: 'Get EVM Project',
            budget: 100000,
          });

          await adapter.recordEVM({
            projectId: project.id,
            date: '2026-07-10',
            pv: 40000,
            ev: 35000,
            ac: 38000,
            bac: 100000,
          });

          await adapter.recordEVM({
            projectId: project.id,
            date: '2026-07-11',
            pv: 50000,
            ev: 45000,
            ac: 48000,
            bac: 100000,
          });

          const evm = await adapter.getEVM(project.id);
          expect(evm).toBeDefined();
          expect(evm?.date).toBe('2026-07-11');
          expect(evm?.evm.pv).toBe(50000);
          expect(evm?.evm.ev).toBe(45000);
        });
      });

      describe('status', () => {
        it('should return global PM status', async () => {
          await adapter.createProject({ name: 'Status Project 1', budget: 50000 });
          await adapter.createProject({ name: 'Status Project 2', budget: 75000 });

          const project = await adapter.createProject({ name: 'Status Tasks Project' });
          await adapter.createTask({ projectId: project.id, title: 'Task 1', status: 'todo' });
          await adapter.createTask({ projectId: project.id, title: 'Task 2', status: 'done' });

          const status = await adapter.getStatus();
          expect(status).toBeDefined();
          expect(status.projects).toBeGreaterThan(0);
          expect(status.tasks).toBeGreaterThan(0);
          expect(status).toHaveProperty('tasksByStatus');
          expect(status).toHaveProperty('totalBudget');
          expect(status.totalBudget).toBeGreaterThan(0);
        });
      });
    });
  }
});
