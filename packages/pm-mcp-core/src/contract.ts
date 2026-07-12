/**
 * @ceoclaw/pm-mcp-core — StorageAdapter contract
 *
 * Unified interface for both JsonFile and API backends.
 * All methods return plain data (no Response objects).
 */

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

// ── Storage Options ─────────────────────────────────────────────────────────────

export interface StorageOptions {
  backend?: 'json' | 'api' | 'dual';
  jsonDir?: string; // for JsonFileAdapter, defaults to ~/.freeclaude/pm
  apiUrl?: string; // for CeoclawApiAdapter, defaults to CEOCLAW_API_URL env
  apiKey?: string; // for CeoclawApiAdapter, defaults to CEOCLAW_API_KEY env
  workspaceId?: string; // for CeoclawApiAdapter, defaults to CEOCLAW_WORKSPACE_ID env
  defaultDirection?: string; // for CeoclawApiAdapter, defaults to CEOCLAW_DEFAULT_DIRECTION env
}

// ── StorageAdapter Interface ────────────────────────────────────────────────────

export interface StorageAdapter {
  /**
   * Create a new project.
   * Returns created project with generated id.
   */
  createProject(input: ProjectCreateInput): Promise<Project>;

  /**
   * List all projects, optionally enriched with task counts.
   */
  listProjects(enrich?: boolean): Promise<(Project | EnrichedProject)[]>;

  /**
   * Get a single project by id.
   * Returns null if not found.
   */
  getProject(id: string): Promise<Project | null>;

  /**
   * Create a new task.
   * Returns created task with generated id.
   */
  createTask(input: TaskCreateInput): Promise<Task>;

  /**
   * Update a task.
   * Accepts both 'id' and 'taskId' (normalizes internally).
   * Returns updated task or null if not found.
   */
  updateTask(input: TaskUpdateInput): Promise<Task | null>;

  /**
   * Get a single task by id.
   * Returns null if not found.
   */
  getTask(id: string): Promise<Task | null>;

  /**
   * List tasks for a project, optionally filtered by status.
   */
  listTasks(projectId: string, filter?: { status?: string }): Promise<Task[]>;

  /**
   * Record EVM data point.
   * Returns calculated metrics.
   */
  recordEVM(data: EVMData): Promise<EVMetrics>;

  /**
   * Get EVM metrics for a project (latest by date).
   * Returns null if no data found.
   */
  getEVM(projectId: string): Promise<{ project: string; date: string; budget: { bac: number; currency: string }; evm: EVMetrics & { pv: number; ev: number; ac: number } } | null>;

  /**
   * Get global PM status dashboard.
   */
  getStatus(): Promise<PMStatus>;
}
