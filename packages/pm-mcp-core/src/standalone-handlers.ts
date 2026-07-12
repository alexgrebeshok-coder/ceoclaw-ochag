/**
 * @ceoclaw/pm-mcp-core — Standalone MCP tool handlers
 *
 * Byte-compatible JSON string responses for freeclaude-dev/mcp-servers/ceoclaw-pm.
 * Storage via StorageAdapter (default JsonFileAdapter).
 */

import type { StorageAdapter } from './contract.js';
import type { TaskStatus, TaskPriority, ProjectStatus, Currency } from './types.js';
import { normalizeTaskId } from './normalize.js';

export const STANDALONE_PM_TOOL_NAMES = [
  'pm_project_create',
  'pm_project_list',
  'pm_task_create',
  'pm_task_update',
  'pm_evm',
  'pm_evm_record',
  'pm_status',
] as const;

export type StandalonePmToolName = (typeof STANDALONE_PM_TOOL_NAMES)[number];

export async function handleStandaloneToolCall(
  storage: StorageAdapter,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  switch (name) {
    case 'pm_project_create':
      return handleProjectCreate(storage, args);
    case 'pm_project_list':
      return handleProjectList(storage, args);
    case 'pm_task_create':
      return handleTaskCreate(storage, args);
    case 'pm_task_update':
      return handleTaskUpdate(storage, args);
    case 'pm_evm':
      return handleEVM(storage, args);
    case 'pm_evm_record':
      return handleEVMRecord(storage, args);
    case 'pm_status':
      return handleStatus(storage, args);
    default:
      return JSON.stringify({ ok: false, error: `Unknown tool: ${name}` });
  }
}

async function handleProjectCreate(
  storage: StorageAdapter,
  args: Record<string, unknown>,
): Promise<string> {
  const project = await storage.createProject({
    name: String(args.name ?? 'Unnamed Project'),
    description: String(args.description ?? ''),
    status: String(args.status ?? 'planning') as ProjectStatus,
    budget: Number(args.budget ?? 0),
    currency: String(args.currency ?? 'RUB') as Currency,
  });
  return JSON.stringify({ ok: true, project }, null, 2);
}

async function handleProjectList(
  storage: StorageAdapter,
  _args: Record<string, unknown>,
): Promise<string> {
  const enriched = await storage.listProjects(true);
  return JSON.stringify(enriched, null, 2);
}

async function handleTaskCreate(
  storage: StorageAdapter,
  args: Record<string, unknown>,
): Promise<string> {
  const task = await storage.createTask({
    projectId: String(args.projectId ?? ''),
    title: String(args.title ?? 'Untitled Task'),
    description: String(args.description ?? ''),
    status: String(args.status ?? 'todo') as TaskStatus,
    priority: String(args.priority ?? 'medium') as TaskPriority,
    assignee: args.assignee ? String(args.assignee) : undefined,
    estimatedHours: Number(args.estimatedHours ?? 0),
    actualHours: Number(args.actualHours ?? 0),
    dependencies: args.dependencies ? String(args.dependencies) : undefined,
  });
  return JSON.stringify({ ok: true, task }, null, 2);
}

async function handleTaskUpdate(
  storage: StorageAdapter,
  args: Record<string, unknown>,
): Promise<string> {
  const id = normalizeTaskId(args) ?? String(args.id ?? '');
  const updated = await storage.updateTask({
    id,
    title: args.title !== undefined ? String(args.title) : undefined,
    description: args.description !== undefined ? String(args.description) : undefined,
    status: args.status !== undefined ? (String(args.status) as TaskStatus) : undefined,
    priority: args.priority !== undefined ? (String(args.priority) as TaskPriority) : undefined,
    assignee: args.assignee !== undefined ? String(args.assignee) : undefined,
    actualHours: args.actualHours !== undefined ? Number(args.actualHours) : undefined,
    estimatedHours: args.estimatedHours !== undefined ? Number(args.estimatedHours) : undefined,
  });

  if (!updated) {
    return JSON.stringify({ ok: false, error: 'Task not found' });
  }
  return JSON.stringify({ ok: true, task: updated }, null, 2);
}

async function handleEVM(storage: StorageAdapter, args: Record<string, unknown>): Promise<string> {
  const projectId = String(args.projectId ?? '');
  const project = await storage.getProject(projectId);
  if (!project) {
    return JSON.stringify({ ok: false, error: 'Project not found' });
  }

  const evm = await storage.getEVM(projectId);
  if (!evm) {
    return JSON.stringify(
      {
        project,
        evm: { message: 'No EVM data yet. Record PV/EV/AC to start tracking.' },
      },
      null,
      2,
    );
  }

  const metrics = evm.evm;
  return JSON.stringify(
    {
      project: evm.project,
      date: evm.date,
      budget: evm.budget,
      evm: {
        pv: metrics.pv,
        ev: metrics.ev,
        ac: metrics.ac,
        cv: metrics.cv,
        sv: metrics.sv,
        cpi: metrics.cpi,
        spi: metrics.spi,
        eac: metrics.eac,
        etc: metrics.etc,
        tcpi: metrics.tcpi,
        vac: metrics.vac,
        completePct: metrics.completePct,
        health: metrics.health,
      },
      interpretation: [
        metrics.cpi >= 1
          ? 'Under budget (CPI ≥ 1.0)'
          : `Over budget (CPI ${metrics.cpi.toFixed(2)} < 1.0)`,
        metrics.spi >= 1
          ? 'Ahead of schedule (SPI ≥ 1.0)'
          : `Behind schedule (SPI ${metrics.spi.toFixed(2)} < 1.0)`,
        `EAC: ${metrics.eac.toFixed(0)} ${project.currency} (${metrics.cpi >= 1 ? 'under' : 'over'} budget by ${Math.abs(metrics.vac).toFixed(0)})`,
      ],
    },
    null,
    2,
  );
}

async function handleEVMRecord(
  storage: StorageAdapter,
  args: Record<string, unknown>,
): Promise<string> {
  const metrics = await storage.recordEVM({
    projectId: String(args.projectId ?? ''),
    date: String(args.date ?? new Date().toISOString().split('T')[0]!),
    pv: Number(args.pv ?? 0),
    ev: Number(args.ev ?? 0),
    ac: Number(args.ac ?? 0),
    bac: Number(args.bac ?? 0),
  });
  return JSON.stringify({ ok: true, ...metrics }, null, 2);
}

async function handleStatus(
  storage: StorageAdapter,
  _args: Record<string, unknown>,
): Promise<string> {
  const status = await storage.getStatus();
  return JSON.stringify(status, null, 2);
}
