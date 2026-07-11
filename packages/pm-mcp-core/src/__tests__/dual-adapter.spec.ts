/**
 * @ceoclaw/pm-mcp-core — DualAdapter tests
 *
 * Mock REST only — never hits live API.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rmSync } from 'node:fs';

import { DualAdapter } from '../dual-adapter.js';
import { createStorage } from '../factory.js';
import { genId } from '../ids.js';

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

function createMockApiState(opts?: { failWrites?: boolean; renameOnCreate?: boolean }) {
  const projects: MockProject[] = [];
  const failWrites = opts?.failWrites ?? false;
  const renameOnCreate = opts?.renameOnCreate ?? false;

  return {
    projects,
    handle(url: string, init?: RequestInit): Response {
      const method = (init?.method ?? 'GET').toUpperCase();
      const path = url.replace(/^https?:\/\/[^/]+/, '');
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

      if (failWrites && method === 'POST' && path === '/api/projects') {
        return json({ error: 'api down' }, 503);
      }

      if (method === 'POST' && path === '/api/projects') {
        const now = new Date().toISOString();
        const p: MockProject = {
          id: genId(),
          name: renameOnCreate ? `${String(body.name ?? '')} (api)` : String(body.name ?? ''),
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

      if (method === 'GET' && path.startsWith('/api/projects')) {
        return json({ projects: [...projects] });
      }

      if (method === 'POST' && path === '/api/tasks') {
        return json({
          id: genId(),
          projectId: String(body.projectId ?? ''),
          title: String(body.title ?? ''),
          description: (body.description as string) ?? null,
          status: String(body.status ?? 'todo'),
          priority: String(body.priority ?? 'medium'),
          dueDate: new Date().toISOString().slice(0, 10),
          estimatedHours: 0,
          actualCost: 0,
          assigneeId: null,
        });
      }

      if (method === 'PATCH' && path.startsWith('/api/tasks/')) {
        return json({ error: 'not found' }, 404);
      }

      if (method === 'GET' && path.startsWith('/api/tasks')) {
        return json({ tasks: [] });
      }

      if (method === 'POST' && path === '/api/evm/record') {
        return json({ ok: true });
      }

      if (method === 'GET' && path.startsWith('/api/evm')) {
        return json({ snapshots: [] });
      }

      return json({ error: `unhandled ${method} ${path}` }, 500);
    },
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('DualAdapter', () => {
  const jsonDir = join(tmpdir(), `pm-dual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  let fetchSpy: ReturnType<typeof vi.spyOn> | undefined;

  beforeEach(() => {
    try {
      rmSync(jsonDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  afterEach(() => {
    fetchSpy?.mockRestore();
  });

  it('reads from json (primary) after dual createProject', async () => {
    const mockApi = createMockApiState();
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
      return mockApi.handle(url, init);
    });

    const dual = new DualAdapter({
      json: { dir: jsonDir },
      api: {
        apiUrl: 'http://test.local',
        apiKey: 'test-key',
        workspaceId: 'test-workspace',
      },
    });

    const project = await dual.createProject({ name: 'Dual Project', budget: 50000 });
    expect(project.name).toBe('Dual Project');

    const listed = await dual.listProjects();
    expect(listed.some((p) => p.id === project.id)).toBe(true);
    expect(mockApi.projects.length).toBe(1);
  });

  it('does not fail when api write fails — logs api_error', async () => {
    const mockApi = createMockApiState({ failWrites: true });
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
      return mockApi.handle(url, init);
    });

    const dual = new DualAdapter({
      json: { dir: jsonDir },
      api: {
        apiUrl: 'http://test.local',
        apiKey: 'test-key',
        workspaceId: 'test-workspace',
      },
    });

    const project = await dual.createProject({ name: 'Resilient', budget: 1 });
    expect(project.name).toBe('Resilient');

    const log = dual.getReportLog();
    expect(log.some((e) => e.kind === 'api_error' && e.operation === 'createProject')).toBe(true);
    expect(mockApi.projects.length).toBe(0);
  });

  it('logs structural divergence when api returns different comparable fields', async () => {
    const mockApi = createMockApiState({ renameOnCreate: true });
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
      return mockApi.handle(url, init);
    });

    const dual = new DualAdapter({
      json: { dir: jsonDir },
      api: {
        apiUrl: 'http://test.local',
        apiKey: 'test-key',
        workspaceId: 'test-workspace',
      },
    });

    await dual.createProject({ name: 'Same Name', budget: 1000 });

    const log = dual.getReportLog();
    const divergence = log.find((e) => e.kind === 'divergence' && e.operation === 'createProject');
    expect(divergence).toBeDefined();
    expect(divergence?.details.diff).toBeDefined();
  });

  it('factory returns DualAdapter for PM_STORAGE_BACKEND=dual', () => {
    const prevBackend = process.env.PM_STORAGE_BACKEND;
    const prevKey = process.env.CEOCLAW_API_KEY;
    const prevWs = process.env.CEOCLAW_WORKSPACE_ID;

    process.env.PM_STORAGE_BACKEND = 'dual';
    process.env.CEOCLAW_API_KEY = 'test-key';
    process.env.CEOCLAW_WORKSPACE_ID = 'test-workspace';

    const storage = createStorage({ jsonDir: jsonDir });
    expect(storage).toBeInstanceOf(DualAdapter);

    if (prevBackend === undefined) delete process.env.PM_STORAGE_BACKEND;
    else process.env.PM_STORAGE_BACKEND = prevBackend;
    if (prevKey === undefined) delete process.env.CEOCLAW_API_KEY;
    else process.env.CEOCLAW_API_KEY = prevKey;
    if (prevWs === undefined) delete process.env.CEOCLAW_WORKSPACE_ID;
    else process.env.CEOCLAW_WORKSPACE_ID = prevWs;
  });
});
