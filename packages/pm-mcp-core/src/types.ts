/**
 * @ceoclaw/pm-mcp-core — Shared types for PM tools
 *
 * Types are normalized across JSON and API backends.
 * Both 'id' and 'taskId' are accepted where applicable (adapter normalizes).
 */

// ── Project Status ─────────────────────────────────────────────────────────────

export type ProjectStatus = 'planning' | 'active' | 'on-hold' | 'completed';

// ── Task Status ───────────────────────────────────────────────────────────────

export type TaskStatus = 'todo' | 'in-progress' | 'done' | 'blocked';

// ── Task Priority ──────────────────────────────────────────────────────────────

export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

// ── Currency ───────────────────────────────────────────────────────────────────

export type Currency = 'RUB' | 'USD' | 'EUR';

// ── Project Entity ─────────────────────────────────────────────────────────────

export interface Project {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
  budget: number;
  currency: Currency;
}

// ── Task Entity ───────────────────────────────────────────────────────────────

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignee?: string; // string in JSON, maps to assigneeId in API
  estimatedHours: number;
  actualHours: number; // maps to actualCost in API
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
  dependencies?: string[]; // array of task IDs
}

// ── EVM Data ──────────────────────────────────────────────────────────────────

export interface EVMData {
  projectId: string;
  date: string; // YYYY-MM-DD
  pv: number; // Planned Value (BCWS)
  ev: number; // Earned Value (BCWP)
  ac: number; // Actual Cost (ACWP)
  bac: number; // Budget at Completion
}

// ── EVM Metrics (calculated) ────────────────────────────────────────────────────

export interface EVMetrics {
  cv: number; // Cost Variance = ev - ac
  sv: number; // Schedule Variance = ev - pv
  cpi: number; // Cost Performance Index = ev / ac
  spi: number; // Schedule Performance Index = ev / pv
  eac: number; // Estimate at Completion
  etc: number; // Estimate to Complete = eac - ac
  tcpi: number; // To-Complete Performance Index = (bac - ev) / (bac - ac)
  vac: number; // Variance at Completion = bac - eac
  completePct: number; // % Complete = (ev / bac) * 100
  health: string; // '🟢 Healthy' | '🟡 Warning' | '🔴 Critical'
}

// ── Enriched Project (for list views) ───────────────────────────────────────────

export interface EnrichedProject extends Project {
  taskCount: number;
  doneTasks: number;
  totalHours: number;
}

// ── Global PM Status ───────────────────────────────────────────────────────────

export interface PMStatus {
  projects: number;
  tasks: number;
  tasksByStatus: {
    todo: number;
    'in-progress': number;
    done: number;
    blocked: number;
  };
  evmRecords: number;
  totalBudget: number;
}

// ── Create Input Types (optional fields for creation) ───────────────────────────

export interface ProjectCreateInput {
  name: string;
  description?: string;
  budget?: number;
  currency?: Currency;
  status?: ProjectStatus;
}

export interface TaskCreateInput {
  projectId: string;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignee?: string;
  estimatedHours?: number;
  actualHours?: number;
  dependencies?: string[] | string; // string gets comma-split
}

export interface TaskUpdateInput {
  id?: string; // JSON contract
  taskId?: string; // in-process contract (normalized)
  status?: TaskStatus;
  actualHours?: number;
  priority?: TaskPriority;
  assignee?: string;
  title?: string;
  description?: string;
  estimatedHours?: number;
}
