/**
 * @ceoclaw/pm-mcp-core — JsonFileAdapter
 *
 * Byte-for-byte compatible with standalone MCP JSON storage.
 * Ported from freeclaude-dev/mcp-servers/ceoclaw-pm/src/index.ts
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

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
import { genId } from './ids.js';
import { calculateEVM } from './evm.js';
import { normalizeTaskId } from './normalize.js';

// ── Storage Directory ─────────────────────────────────────────────────────────

export const DEFAULT_PM_DIR = join(homedir(), '.freeclaude', 'pm');

function ensureDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

/**
 * Read JSON file with fallback (exported for byte-compat tests).
 * Matches standalone MCP semantics: missing/invalid → fallback.
 */
export function readJSON<T>(file: string, fallback: T, dir: string): T {
  const path = join(dir, file);
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

/**
 * Write JSON with EXACT format: 2-space indent + trailing newline.
 * Byte-for-byte compatible with standalone MCP (`freeclaude-dev/mcp-servers/ceoclaw-pm`).
 */
export function writeJSON(file: string, data: unknown, dir: string): void {
  ensureDir(dir);
  writeFileSync(join(dir, file), JSON.stringify(data, null, 2) + '\n');
}

// ── JsonFileAdapter Class ─────────────────────────────────────────────────────

export interface JsonFileAdapterOptions {
  dir?: string; // defaults to ~/.freeclaude/pm
}

export class JsonFileAdapter implements StorageAdapter {
  private dir: string;

  constructor(opts: JsonFileAdapterOptions = {}) {
    this.dir = opts.dir ?? DEFAULT_PM_DIR;
  }

  // ── Projects ───────────────────────────────────────────────────────────────

  async createProject(input: ProjectCreateInput): Promise<Project> {
    const projects = this.getProjects();
    const project: Project = {
      id: genId(),
      name: input.name,
      description: input.description ?? '',
      status: input.status ?? 'planning',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      budget: input.budget ?? 0,
      currency: input.currency ?? 'RUB',
    };
    projects.push(project);
    writeJSON('projects.json', projects, this.dir);
    return project;
  }

  async listProjects(enrich = false): Promise<(Project | EnrichedProject)[]> {
    const projects = this.getProjects();
    if (!enrich) return projects;

    const tasks = this.getTasks();
    return projects.map((p) => {
      const pTasks = tasks.filter((t) => t.projectId === p.id);
      return {
        ...p,
        taskCount: pTasks.length,
        doneTasks: pTasks.filter((t) => t.status === 'done').length,
        totalHours: pTasks.reduce((s, t) => s + t.estimatedHours, 0),
      } satisfies EnrichedProject;
    });
  }

  async getProject(id: string): Promise<Project | null> {
    const projects = this.getProjects();
    return projects.find((p) => p.id === id) ?? null;
  }

  // ── Tasks ───────────────────────────────────────────────────────────────────

  async createTask(input: TaskCreateInput): Promise<Task> {
    const tasks = this.getTasks();
    const task: Task = {
      id: genId(),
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
      dependencies:
        typeof input.dependencies === 'string'
          ? input.dependencies.split(',').map((s) => s.trim())
          : input.dependencies,
    };
    tasks.push(task);
    writeJSON('tasks.json', tasks, this.dir);
    return task;
  }

  async updateTask(input: TaskUpdateInput): Promise<Task | null> {
    const tasks = this.getTasks();
    const id = normalizeTaskId(input);
    if (id === undefined) return null;

    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;

    const task = tasks[idx]!;
    if (input.title !== undefined) task.title = input.title;
    if (input.description !== undefined) task.description = input.description;
    if (input.status !== undefined) task.status = input.status;
    if (input.priority !== undefined) task.priority = input.priority;
    if (input.assignee !== undefined) task.assignee = input.assignee;
    if (input.actualHours !== undefined) task.actualHours = input.actualHours;
    if (input.estimatedHours !== undefined) task.estimatedHours = input.estimatedHours;
    task.updatedAt = new Date().toISOString();

    tasks[idx] = task;
    writeJSON('tasks.json', tasks, this.dir);
    return task;
  }

  async getTask(id: string): Promise<Task | null> {
    const tasks = this.getTasks();
    return tasks.find((t) => t.id === id) ?? null;
  }

  async listTasks(projectId: string, filter?: { status?: string }): Promise<Task[]> {
    const tasks = this.getTasks();
    let filtered = tasks.filter((t) => t.projectId === projectId);
    if (filter?.status) {
      filtered = filtered.filter((t) => t.status === filter.status);
    }
    return filtered;
  }

  // ── EVM ─────────────────────────────────────────────────────────────────────

  async recordEVM(data: EVMData): Promise<EVMetrics> {
    const evmData = this.getEVMData();
    evmData.push(data);
    writeJSON('evm.json', evmData, this.dir);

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
    const project = await this.getProject(projectId);
    if (!project) return null;

    const evmData = this.getEVMData();
    const latest = evmData
      .filter((e) => e.projectId === projectId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

    if (!latest) {
      return null;
    }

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
  }

  // ── Status ─────────────────────────────────────────────────────────────────

  async getStatus(): Promise<PMStatus> {
    const projects = this.getProjects();
    const tasks = this.getTasks();
    const evmData = this.getEVMData();

    return {
      projects: projects.length,
      tasks: tasks.length,
      tasksByStatus: {
        todo: tasks.filter((t) => t.status === 'todo').length,
        'in-progress': tasks.filter((t) => t.status === 'in-progress').length,
        done: tasks.filter((t) => t.status === 'done').length,
        blocked: tasks.filter((t) => t.status === 'blocked').length,
      },
      evmRecords: evmData.length,
      totalBudget: projects.reduce((s, p) => s + p.budget, 0),
    };
  }

  // ── Private Helpers ─────────────────────────────────────────────────────────

  private getProjects(): Project[] {
    return readJSON<Project[]>('projects.json', [], this.dir);
  }

  private getTasks(): Task[] {
    return readJSON<Task[]>('tasks.json', [], this.dir);
  }

  private getEVMData(): EVMData[] {
    return readJSON<EVMData[]>('evm.json', [], this.dir);
  }
}
