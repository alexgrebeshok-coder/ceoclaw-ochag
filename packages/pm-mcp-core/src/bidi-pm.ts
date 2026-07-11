/**
 * @ceoclaw/pm-mcp-core — OpenClaw bidi PM tool handlers
 *
 * Consolidated from freeclaude-dev/openclaw-plugin/bidi-mcp.mjs (PM tools only).
 * Context tool (freeclaude_project_context) stays in the plugin.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const PM_STATE_FILE = 'pm-state.json';

export interface BidiPmTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface BidiPmProject {
  id: string;
  name: string;
  status: string;
  budget: number;
  spent: number;
  startDate: string;
  endDate?: string;
  createdAt: string;
  updatedAt: string;
  sessionKey?: string;
  workdir?: string;
  contextKey?: string;
}

export interface BidiPmTask {
  id: string;
  projectId: string;
  title: string;
  status: string;
  priority: string;
  assignee?: string;
  estimatedHours?: number;
  actualHours?: number;
  dueDate?: string;
  sessionKey?: string;
  workdir?: string;
  contextKey?: string;
  createdAt: string;
  updatedAt: string;
}

interface BidiPmState {
  version: number;
  projectCounter: number;
  taskCounter: number;
  projects: BidiPmProject[];
  tasks: BidiPmTask[];
}

function readString(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function readPositiveNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseFloat(value.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return undefined;
}

function ensureStateDir(stateDir: string): string {
  if (!existsSync(stateDir)) mkdirSync(stateDir, { recursive: true });
  return stateDir;
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!existsSync(filePath)) return fallback;
    const raw = readFileSync(filePath, 'utf8');
    return raw.trim() ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath: string, payload: unknown): void {
  ensureStateDir(dirname(filePath));
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  renameSync(tmpPath, filePath);
}

function getPmStatePath(stateDir: string): string {
  return join(ensureStateDir(stateDir), PM_STATE_FILE);
}

function normalizeContext(args: { sessionKey?: unknown; workdir?: unknown }): {
  sessionKey: string;
  workdir: string;
} {
  return {
    sessionKey: readString(args.sessionKey),
    workdir: readString(args.workdir),
  };
}

function buildContextKey(context: { sessionKey: string; workdir: string }): string {
  return `${context.sessionKey || '-'}::${context.workdir || '-'}`;
}

export function loadBidiPmState(stateDir: string): BidiPmState {
  const payload = readJsonFile(getPmStatePath(stateDir), {
    version: 1,
    projectCounter: 0,
    taskCounter: 0,
    projects: [],
    tasks: [],
  });
  return {
    version: 1,
    projectCounter:
      typeof payload?.projectCounter === 'number' && Number.isFinite(payload.projectCounter)
        ? payload.projectCounter
        : 0,
    taskCounter:
      typeof payload?.taskCounter === 'number' && Number.isFinite(payload.taskCounter)
        ? payload.taskCounter
        : 0,
    projects: Array.isArray(payload?.projects) ? payload.projects : [],
    tasks: Array.isArray(payload?.tasks) ? payload.tasks : [],
  };
}

export function saveBidiPmState(stateDir: string, state: BidiPmState): void {
  writeJsonFile(getPmStatePath(stateDir), {
    version: 1,
    updatedAt: Date.now(),
    projectCounter: state.projectCounter,
    taskCounter: state.taskCounter,
    projects: state.projects,
    tasks: state.tasks,
  });
}

export const BIDI_PM_TOOLS: BidiPmTool[] = [
  {
    name: 'pm_project_create',
    description:
      'Create a project in the shared PM store. Optionally bind it to sessionKey/workdir for bidirectional MCP workflows.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name' },
        budget: { type: 'number', description: 'Budget in rubles' },
        startDate: { type: 'string', description: 'Start date (YYYY-MM-DD)' },
        endDate: { type: 'string', description: 'End date (YYYY-MM-DD, optional)' },
        workdir: { type: 'string', description: 'Optional shared workdir for this project context.' },
        sessionKey: { type: 'string', description: 'Optional shared OpenClaw session key.' },
      },
      required: ['name', 'budget', 'startDate'],
    },
  },
  {
    name: 'pm_project_list',
    description: 'List PM projects. Can be filtered by shared sessionKey/workdir context.',
    inputSchema: {
      type: 'object',
      properties: {
        workdir: { type: 'string' },
        sessionKey: { type: 'string' },
      },
    },
  },
  {
    name: 'pm_task_create',
    description: 'Create a PM task inside a project. Shared context is inherited from the project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        title: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
        assignee: { type: 'string' },
        estimatedHours: { type: 'number' },
        dueDate: { type: 'string' },
      },
      required: ['projectId', 'title'],
    },
  },
  {
    name: 'pm_task_update',
    description: 'Update task status, spent hours, or assignee in the shared PM store.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        status: { type: 'string', enum: ['todo', 'in-progress', 'review', 'done'] },
        actualHours: { type: 'number' },
        assignee: { type: 'string' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'pm_evm',
    description: 'Calculate EVM metrics for a PM project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        percentComplete: { type: 'number', description: 'Current % complete (0-100)' },
      },
      required: ['projectId', 'percentComplete'],
    },
  },
  {
    name: 'pm_status',
    description:
      'Get a PM project status report with context binding, tasks, progress, and budget info.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
      },
      required: ['projectId'],
    },
  },
];

export function isBidiPmTool(name: string): boolean {
  return BIDI_PM_TOOLS.some((tool) => tool.name === name);
}

function filterProjectsByContext(
  projects: BidiPmProject[],
  context: { sessionKey: string; workdir: string },
): BidiPmProject[] {
  if (!context.sessionKey && !context.workdir) {
    return projects;
  }
  return projects.filter((project) => {
    if (context.sessionKey && project.sessionKey !== context.sessionKey) {
      return false;
    }
    if (context.workdir && project.workdir !== context.workdir) {
      return false;
    }
    return true;
  });
}

export function buildBidiEvm(
  project: Pick<BidiPmProject, 'name' | 'budget' | 'spent'>,
  percentComplete: number,
): {
  project: string;
  pv: number;
  ev: number;
  ac: number;
  cpi: number;
  spi: number;
  eac: number;
  variance: number;
  status: string;
} {
  const pv = project.budget;
  const ev = pv * (percentComplete / 100);
  const ac = project.spent;
  const cpiRaw = ac > 0 ? ev / ac : ev > 0 ? Infinity : 0;
  const cpi = cpiRaw === Infinity ? 999.99 : Number(cpiRaw.toFixed(2));
  const spi = pv > 0 ? Number((ev / pv).toFixed(2)) : 0;
  const eac = cpiRaw > 0 && Number.isFinite(cpiRaw) ? Number((pv / cpiRaw).toFixed(2)) : pv;
  const variance = Number((ev - ac).toFixed(2));

  let status = 'on-track';
  if (cpiRaw === Infinity || cpiRaw > 1.1) {
    status = 'ahead';
  } else if (cpiRaw < 0.8 || spi < 0.8) {
    status = 'behind';
  } else if (cpiRaw < 0.95 || spi < 0.95) {
    status = 'at-risk';
  }

  return {
    project: project.name,
    pv,
    ev,
    ac,
    cpi,
    spi,
    eac,
    variance,
    status,
  };
}

function handleProjectCreate(args: Record<string, unknown>, stateDir: string): string {
  const state = loadBidiPmState(stateDir);
  state.projectCounter += 1;

  const context = normalizeContext(args);
  const project: BidiPmProject = {
    id: `proj_${state.projectCounter.toString(36)}`,
    name: readString(args.name) || 'Untitled',
    status: 'planning',
    budget: readPositiveNumber(args.budget) || 0,
    spent: 0,
    startDate: readString(args.startDate) || new Date().toISOString().slice(0, 10),
    endDate: readString(args.endDate) || undefined,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    sessionKey: context.sessionKey,
    workdir: context.workdir,
    contextKey: buildContextKey(context),
  };

  state.projects.push(project);
  saveBidiPmState(stateDir, state);

  return JSON.stringify(
    {
      success: true,
      project: {
        id: project.id,
        name: project.name,
        budget: project.budget,
        sessionKey: project.sessionKey || null,
        workdir: project.workdir || null,
      },
    },
    null,
    2,
  );
}

function handleProjectList(args: Record<string, unknown>, stateDir: string): string {
  const state = loadBidiPmState(stateDir);
  const context = normalizeContext(args);
  const projects = filterProjectsByContext(state.projects, context).map((project) => {
    const tasks = state.tasks.filter((task) => task.projectId === project.id);
    return {
      id: project.id,
      name: project.name,
      status: project.status,
      budget: project.budget,
      spent: project.spent,
      sessionKey: project.sessionKey || null,
      workdir: project.workdir || null,
      tasks: tasks.length,
      done: tasks.filter((task) => task.status === 'done').length,
    };
  });

  return JSON.stringify({ total: projects.length, projects }, null, 2);
}

function handleTaskCreate(args: Record<string, unknown>, stateDir: string): string {
  const state = loadBidiPmState(stateDir);
  const project = state.projects.find((entry) => entry.id === readString(args.projectId));
  if (!project) {
    return JSON.stringify({ error: `Project not found: ${readString(args.projectId)}` });
  }

  state.taskCounter += 1;
  const task: BidiPmTask = {
    id: `task_${state.taskCounter.toString(36)}`,
    projectId: project.id,
    title: readString(args.title) || 'Untitled',
    status: 'todo',
    priority: ['low', 'medium', 'high', 'critical'].includes(readString(args.priority))
      ? readString(args.priority)
      : 'medium',
    assignee: readString(args.assignee) || undefined,
    estimatedHours: readPositiveNumber(args.estimatedHours),
    actualHours: undefined,
    dueDate: readString(args.dueDate) || undefined,
    sessionKey: project.sessionKey,
    workdir: project.workdir,
    contextKey: project.contextKey,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  state.tasks.push(task);
  project.updatedAt = new Date().toISOString();
  saveBidiPmState(stateDir, state);

  return JSON.stringify(
    {
      success: true,
      task: {
        id: task.id,
        title: task.title,
        priority: task.priority,
        sessionKey: task.sessionKey || null,
        workdir: task.workdir || null,
      },
    },
    null,
    2,
  );
}

function handleTaskUpdate(args: Record<string, unknown>, stateDir: string): string {
  const state = loadBidiPmState(stateDir);
  const task = state.tasks.find((entry) => entry.id === readString(args.taskId));
  if (!task) {
    return JSON.stringify({ error: `Task not found: ${readString(args.taskId)}` });
  }

  if (readString(args.status)) {
    task.status = readString(args.status);
  }
  if (args.actualHours !== undefined) {
    task.actualHours = readPositiveNumber(args.actualHours) || 0;
  }
  if (readString(args.assignee)) {
    task.assignee = readString(args.assignee);
  }
  task.updatedAt = new Date().toISOString();

  const project = state.projects.find((entry) => entry.id === task.projectId);
  if (project) {
    project.spent =
      state.tasks
        .filter((entry) => entry.projectId === project.id)
        .reduce((sum, entry) => sum + (entry.actualHours || 0), 0) * 3000;
    project.updatedAt = new Date().toISOString();
  }

  saveBidiPmState(stateDir, state);

  return JSON.stringify(
    {
      success: true,
      task: {
        id: task.id,
        status: task.status,
        hours: task.actualHours ?? null,
        assignee: task.assignee || null,
      },
    },
    null,
    2,
  );
}

function handleEvm(args: Record<string, unknown>, stateDir: string): string {
  const state = loadBidiPmState(stateDir);
  const project = state.projects.find((entry) => entry.id === readString(args.projectId));
  if (!project) {
    return JSON.stringify({ error: `Project not found: ${readString(args.projectId)}` });
  }
  const percentComplete = Math.min(100, Math.max(0, readPositiveNumber(args.percentComplete) || 0));
  return JSON.stringify(buildBidiEvm(project, percentComplete), null, 2);
}

function handleStatus(args: Record<string, unknown>, stateDir: string): string {
  const state = loadBidiPmState(stateDir);
  const project = state.projects.find((entry) => entry.id === readString(args.projectId));
  if (!project) {
    return JSON.stringify({ error: `Project not found: ${readString(args.projectId)}` });
  }

  const projectTasks = state.tasks.filter((task) => task.projectId === project.id);
  const doneTasks = projectTasks.filter((task) => task.status === 'done').length;
  const percentComplete = projectTasks.length === 0 ? 0 : (doneTasks / projectTasks.length) * 100;
  const evm = buildBidiEvm(project, percentComplete);

  return JSON.stringify(
    {
      project: project.name,
      context: {
        sessionKey: project.sessionKey || null,
        workdir: project.workdir || null,
      },
      tasks: {
        total: projectTasks.length,
        done: doneTasks,
        active: projectTasks.filter((task) => task.status !== 'done').length,
      },
      progress: `${percentComplete.toFixed(1)}%`,
      budget: {
        planned: project.budget,
        spent: project.spent,
        remaining: Math.max(0, project.budget - project.spent),
      },
      evm,
      alerts: [
        ...(project.spent > project.budget ? ['Budget exceeded'] : []),
        ...(projectTasks.some((task) => task.priority === 'critical' && task.status !== 'done')
          ? ['Critical tasks still open']
          : []),
      ],
    },
    null,
    2,
  );
}

/** PM-only dispatch (excludes freeclaude_project_context). */
export function handleBidiPmToolCall(
  name: string,
  args: Record<string, unknown>,
  stateDir: string,
): string {
  switch (name) {
    case 'pm_project_create':
      return handleProjectCreate(args, stateDir);
    case 'pm_project_list':
      return handleProjectList(args, stateDir);
    case 'pm_task_create':
      return handleTaskCreate(args, stateDir);
    case 'pm_task_update':
      return handleTaskUpdate(args, stateDir);
    case 'pm_evm':
      return handleEvm(args, stateDir);
    case 'pm_status':
      return handleStatus(args, stateDir);
    default:
      return JSON.stringify({ error: `Unknown bidirectional PM tool: ${name}` });
  }
}

/** Enrich project with tasks for context collectors. */
export function enrichBidiProject(
  project: BidiPmProject,
  tasks: BidiPmTask[],
): BidiPmProject & { tasks: BidiPmTask[] } {
  const projectTasks = tasks.filter((task) => task.projectId === project.id);
  return {
    ...project,
    tasks: projectTasks,
  };
}

export function filterBidiProjectsByContext(
  projects: BidiPmProject[],
  context: { sessionKey?: unknown; workdir?: unknown },
): BidiPmProject[] {
  return filterProjectsByContext(projects, normalizeContext(context));
}
