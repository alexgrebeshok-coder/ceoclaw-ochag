/**
 * @ceoclaw/pm-mcp-core — CeoclawApiAdapter
 *
 * Client to CEOClaw REST API.
 * Default-OFF in phase 0 (requires explicit opt-in via PM_STORAGE_BACKEND=api).
 *
 * Env vars required:
 * - CEOCLAW_API_URL (base URL, default: http://localhost:3000)
 * - CEOCLAW_API_KEY (API key for auth)
 * - CEOCLAW_WORKSPACE_ID (workspace isolation)
 * - CEOCLAW_DEFAULT_DIRECTION (default project direction)
 */

import type { StorageAdapter } from './contract.js';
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
} from './types.js';
import { calculateEVM } from './evm.js';
import { normalizeStatusToApi, normalizeStatusToJson, normalizeTaskId } from './normalize.js';

// ── Types ─────────────────────────────────────────────────────────────────────

interface CeoclawApiProject {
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
}

interface CeoclawApiTask {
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
}

// ── CeoclawApiAdapter Class ─────────────────────────────────────────────────────

export interface CeoclawApiAdapterOptions {
  apiUrl?: string;
  apiKey?: string;
  workspaceId?: string;
  defaultDirection?: string;
}

export class CeoclawApiAdapter implements StorageAdapter {
  private apiUrl: string;
  private apiKey: string;
  private workspaceId: string;
  private defaultDirection: string;

  constructor(opts: CeoclawApiAdapterOptions = {}) {
    this.apiUrl = opts.apiUrl ?? process.env.CEOCLAW_API_URL ?? 'http://localhost:3000';
    this.apiKey = opts.apiKey ?? process.env.CEOCLAW_API_KEY ?? '';
    this.workspaceId = opts.workspaceId ?? process.env.CEOCLAW_WORKSPACE_ID ?? '';
    this.defaultDirection = opts.defaultDirection ?? process.env.CEOCLAW_DEFAULT_DIRECTION ?? 'construction';

    if (!this.apiKey) {
      throw new Error('CeoclawApiAdapter requires CEOCLAW_API_KEY env var or apiKey option');
    }
    if (!this.workspaceId) {
      throw new Error('CeoclawApiAdapter requires CEOCLAW_WORKSPACE_ID env var or workspaceId option');
    }
  }

  // ── HTTP Client ─────────────────────────────────────────────────────────────

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
  ): Promise<T> {
    const url = `${this.apiUrl}${endpoint}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    // Auth: use API key header (exact header name from middleware)
    if (this.apiKey) {
      headers['x-api-key'] = this.apiKey;
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`API request failed: ${response.status} ${response.statusText} - ${text}`);
    }

    return response.json() as Promise<T>;
  }

  // ── Projects ───────────────────────────────────────────────────────────────

  async createProject(input: ProjectCreateInput): Promise<Project> {
    const body = {
      name: input.name,
      description: input.description ?? '',
      status: normalizeStatusToApi(input.status ?? 'planning'),
      direction: this.defaultDirection,
      priority: 'medium',
      start: new Date().toISOString().split('T')[0],
      end: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // +90 days
      budgetPlan: input.budget ?? 0,
      budgetFact: 0,
      progress: 0,
      health: 'good',
      location: null,
    };

    const apiProject = await this.request<CeoclawApiProject>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    return this.mapApiProjectToJson(apiProject);
  }

  async listProjects(enrich = false): Promise<(Project | EnrichedProject)[]> {
    const response = await this.request<{ projects: CeoclawApiProject[] }>(
      `/api/projects?includeTasks=${enrich}`,
    );

    return response.projects.map((p) => this.mapApiProjectToJson(p));
  }

  async getProject(id: string): Promise<Project | null> {
    try {
      const apiProject = await this.request<CeoclawApiProject>(`/api/projects/${id}`);
      return this.mapApiProjectToJson(apiProject);
    } catch {
      return null;
    }
  }

  // ── Tasks ───────────────────────────────────────────────────────────────────

  async createTask(input: TaskCreateInput): Promise<Task> {
    const body = {
      projectId: input.projectId,
      title: input.title,
      description: input.description ?? '',
      status: normalizeStatusToApi(input.status ?? 'todo'),
      priority: input.priority ?? 'medium',
      dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // +7 days
      estimatedHours: input.estimatedHours ?? 0,
      actualCost: input.actualHours ?? 0, // API uses actualCost, matches updateTask's mapping
      assigneeId: null, // TODO: find-or-create TeamMember from input.assignee
    };

    const apiTask = await this.request<CeoclawApiTask>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    return this.mapApiTaskToJson(apiTask);
  }

  async updateTask(input: TaskUpdateInput): Promise<Task | null> {
    const id = normalizeTaskId(input);
    if (id === undefined) return null;

    const existing = await this.getTask(id);
    if (!existing) return null;

    const body: Record<string, unknown> = {};
    if (input.title !== undefined) body.title = input.title;
    if (input.description !== undefined) body.description = input.description;
    if (input.status !== undefined) body.status = normalizeStatusToApi(input.status);
    if (input.priority !== undefined) body.priority = input.priority;
    if (input.assignee !== undefined) {
      // TODO: find-or-create TeamMember
      body.assigneeId = null;
    }
    if (input.actualHours !== undefined) body.actualCost = input.actualHours;
    if (input.estimatedHours !== undefined) body.estimatedHours = input.estimatedHours;

    const apiTask = await this.request<CeoclawApiTask>(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });

    return this.mapApiTaskToJson(apiTask);
  }

  async getTask(id: string): Promise<Task | null> {
    try {
      // Prefer single-resource endpoint; fall back to list scan if 404.
      try {
        const apiTask = await this.request<CeoclawApiTask>(`/api/tasks/${id}`);
        return this.mapApiTaskToJson(apiTask);
      } catch {
        const response = await this.request<{ tasks: CeoclawApiTask[] }>('/api/tasks');
        const apiTask = response.tasks.find((t) => t.id === id);
        return apiTask ? this.mapApiTaskToJson(apiTask) : null;
      }
    } catch {
      return null;
    }
  }

  async listTasks(projectId: string, filter?: { status?: string }): Promise<Task[]> {
    const params = new URLSearchParams({ projectId });
    if (filter?.status) params.set('status', normalizeStatusToApi(filter.status));

    const response = await this.request<{ tasks: CeoclawApiTask[] }>(`/api/tasks?${params.toString()}`);
    return response.tasks.map((t) => this.mapApiTaskToJson(t));
  }

  // ── EVM ─────────────────────────────────────────────────────────────────────

  async recordEVM(data: EVMData): Promise<EVMetrics> {
    // Record via /api/evm/record (phase 2: implement this endpoint)
    await this.request('/api/evm/record', {
      method: 'POST',
      body: JSON.stringify(data),
    });

    const project = await this.getProject(data.projectId);
    const bac = data.bac || project?.budget || 0;
    return calculateEVM(bac, data.pv, data.ev, data.ac);
  }

  async getEVM(
    projectId: string,
  ): Promise<
    | { project: string; date: string; budget: { bac: number; currency: string }; evm: EVMetrics & { pv: number; ev: number; ac: number } }
    | null
  > {
    // Get latest EVM snapshot from /api/evm?projectId=...
    try {
      const response = await this.request<{ snapshots: Array<{ date: string; pv: number; ev: number; ac: number; bac: number }> }>(
        `/api/evm?projectId=${projectId}`,
      );
      const latest = response.snapshots[0];
      if (!latest) return null;

      const project = await this.getProject(projectId);
      if (!project) return null;

      const metrics = calculateEVM(project.budget, latest.pv, latest.ev, latest.ac);

      return {
        project: project.name,
        date: latest.date,
        budget: { bac: project.budget, currency: project.currency },
        evm: {
          pv: latest.pv,
          ev: latest.ev,
          ac: latest.ac,
          ...metrics,
        },
      };
    } catch {
      return null;
    }
  }

  // ── Status ─────────────────────────────────────────────────────────────────

  async getStatus(): Promise<PMStatus> {
    const projects = await this.listProjects(false);
    const tasks = await this.request<{ tasks: CeoclawApiTask[] }>('/api/tasks');
    const evmSnapshots = await this.request<{ snapshots: unknown[] }>('/api/evm');

    return {
      projects: projects.length,
      tasks: tasks.tasks.length,
      tasksByStatus: {
        todo: tasks.tasks.filter((t) => t.status === 'todo').length,
        'in-progress': tasks.tasks.filter((t) => t.status === 'in_progress').length,
        done: tasks.tasks.filter((t) => t.status === 'done').length,
        blocked: tasks.tasks.filter((t) => t.status === 'blocked').length,
      },
      evmRecords: evmSnapshots.snapshots.length,
      totalBudget: projects.reduce((s, p) => s + p.budget, 0),
    };
  }

  // ── Mapping Helpers ─────────────────────────────────────────────────────────

  private mapApiProjectToJson(api: CeoclawApiProject): Project {
    return {
      id: api.id,
      name: api.name,
      description: api.description ?? '',
      status: normalizeStatusToJson(api.status) as Project['status'],
      createdAt: api.createdAt,
      updatedAt: api.updatedAt,
      budget: api.budgetPlan ?? 0,
      currency: 'RUB', // API doesn't track currency per project, default to RUB
    };
  }

  private mapApiTaskToJson(api: CeoclawApiTask): Task {
    return {
      id: api.id,
      projectId: api.projectId,
      title: api.title,
      description: api.description ?? '',
      status: normalizeStatusToJson(api.status) as Task['status'],
      priority: api.priority as Task['priority'],
      assignee: api.assignee?.name,
      estimatedHours: api.estimatedHours ?? 0,
      actualHours: api.actualCost, // API uses actualCost, we map to actualHours
      createdAt: new Date().toISOString(), // API doesn't expose createdAt
      updatedAt: new Date().toISOString(), // API doesn't expose updatedAt
    };
  }
}
