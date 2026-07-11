/**
 * @ceoclaw/pm-mcp-core — DualAdapter
 *
 * dual-write: json = source of truth (reads + primary writes), api = best-effort mirror.
 * API errors never fail the operation; divergences are logged structurally.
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
import { JsonFileAdapter, type JsonFileAdapterOptions } from './json-file-adapter.js';
import { CeoclawApiAdapter, type CeoclawApiAdapterOptions } from './api-adapter.js';
import {
  createReportEntry,
  type DualReportCallback,
  type DualReportEntry,
} from './dual-report.js';

export interface DualAdapterOptions {
  json?: JsonFileAdapterOptions;
  api?: CeoclawApiAdapterOptions;
  onReport?: DualReportCallback;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function pickComparableProject(p: Project | null | undefined): Record<string, unknown> | null {
  if (!p) return null;
  return {
    name: p.name,
    description: p.description,
    status: p.status,
    budget: p.budget,
    currency: p.currency,
  };
}

function pickComparableTask(t: Task | null | undefined): Record<string, unknown> | null {
  if (!t) return null;
  return {
    projectId: t.projectId,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    assignee: t.assignee ?? null,
    estimatedHours: t.estimatedHours,
    actualHours: t.actualHours,
  };
}

function shallowDiff(
  a: Record<string, unknown> | null,
  b: Record<string, unknown> | null,
): Record<string, { json: unknown; api: unknown }> | null {
  if (!a || !b) return a === b ? null : { _missing: { json: a, api: b } };
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const diff: Record<string, { json: unknown; api: unknown }> = {};
  for (const key of keys) {
    if (a[key] !== b[key]) {
      diff[key] = { json: a[key], api: b[key] };
    }
  }
  return Object.keys(diff).length > 0 ? diff : null;
}

export class DualAdapter implements StorageAdapter {
  private primary: JsonFileAdapter;
  private secondary: CeoclawApiAdapter;
  private reportLog: DualReportEntry[] = [];
  private onReport?: DualReportCallback;

  constructor(opts: DualAdapterOptions = {}) {
    this.primary = new JsonFileAdapter(opts.json);
    this.secondary = new CeoclawApiAdapter(opts.api);
    this.onReport = opts.onReport;
  }

  /** Snapshot of dual-write report log (api errors + divergences). */
  getReportLog(): readonly DualReportEntry[] {
    return this.reportLog;
  }

  clearReportLog(): void {
    this.reportLog = [];
  }

  private pushReport(entry: DualReportEntry): void {
    this.reportLog.push(entry);
    this.onReport?.(entry);
  }

  private logApiError(operation: string, err: unknown, context?: Record<string, unknown>): void {
    this.pushReport(
      createReportEntry(operation, 'api_error', {
        message: errorMessage(err),
        ...context,
      }),
    );
  }

  private logDivergence(
    operation: string,
    diff: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): void {
    this.pushReport(
      createReportEntry(operation, 'divergence', {
        diff,
        ...context,
      }),
    );
  }

  private async mirrorWrite<T>(
    operation: string,
    primaryFn: () => Promise<T>,
    secondaryFn: () => Promise<T>,
    compare?: (primary: T, secondary: T) => Record<string, unknown> | null,
  ): Promise<T> {
    const result = await primaryFn();
    try {
      const apiResult = await secondaryFn();
      if (compare) {
        const diff = compare(result, apiResult);
        if (diff) {
          this.logDivergence(operation, diff);
        }
      }
    } catch (err) {
      this.logApiError(operation, err);
    }
    return result;
  }

  async createProject(input: ProjectCreateInput): Promise<Project> {
    return this.mirrorWrite(
      'createProject',
      () => this.primary.createProject(input),
      () => this.secondary.createProject(input),
      (json, api) => shallowDiff(pickComparableProject(json), pickComparableProject(api)),
    );
  }

  async listProjects(enrich = false): Promise<(Project | EnrichedProject)[]> {
    return this.primary.listProjects(enrich);
  }

  async getProject(id: string): Promise<Project | null> {
    return this.primary.getProject(id);
  }

  async createTask(input: TaskCreateInput): Promise<Task> {
    return this.mirrorWrite(
      'createTask',
      () => this.primary.createTask(input),
      () => this.secondary.createTask(input),
      (json, api) => shallowDiff(pickComparableTask(json), pickComparableTask(api)),
    );
  }

  async updateTask(input: TaskUpdateInput): Promise<Task | null> {
    const jsonResult = await this.primary.updateTask(input);
    if (!jsonResult) return null;

    try {
      const apiResult = await this.secondary.updateTask(input);
      const diff = shallowDiff(pickComparableTask(jsonResult), pickComparableTask(apiResult));
      if (diff) {
        this.logDivergence('updateTask', diff, { taskId: jsonResult.id });
      }
    } catch (err) {
      this.logApiError('updateTask', err, { taskId: jsonResult.id });
    }
    return jsonResult;
  }

  async getTask(id: string): Promise<Task | null> {
    return this.primary.getTask(id);
  }

  async listTasks(projectId: string, filter?: { status?: string }): Promise<Task[]> {
    return this.primary.listTasks(projectId, filter);
  }

  async recordEVM(data: EVMData): Promise<EVMetrics> {
    const jsonMetrics = await this.primary.recordEVM(data);
    try {
      const apiMetrics = await this.secondary.recordEVM(data);
      const diff = shallowDiff(
        jsonMetrics as unknown as Record<string, unknown>,
        apiMetrics as unknown as Record<string, unknown>,
      );
      if (diff) {
        this.logDivergence('recordEVM', diff, { projectId: data.projectId, date: data.date });
      }
    } catch (err) {
      this.logApiError('recordEVM', err, { projectId: data.projectId, date: data.date });
    }
    return jsonMetrics;
  }

  async getEVM(
    projectId: string,
  ): Promise<
    | {
        project: string;
        date: string;
        budget: { bac: number; currency: string };
        evm: EVMetrics & { pv: number; ev: number; ac: number };
      }
    | null
  > {
    return this.primary.getEVM(projectId);
  }

  async getStatus(): Promise<PMStatus> {
    return this.primary.getStatus();
  }
}
