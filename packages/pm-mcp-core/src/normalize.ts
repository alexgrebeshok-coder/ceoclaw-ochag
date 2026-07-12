/**
 * @ceoclaw/pm-mcp-core — Normalization utilities
 *
 * Handles id/taskId dual-contract and status normalization.
 */

import type { TaskStatus, TaskUpdateInput } from './types.js';

// ── id/taskId Normalization ─────────────────────────────────────────────────────

/**
 * Extract task ID from input that may contain 'id' or 'taskId'.
 * Priority: 'id' (JSON contract) > 'taskId' (in-process contract).
 */
export function normalizeTaskId(input: TaskUpdateInput): string | undefined {
  if (input.id !== undefined) return input.id;
  if (input.taskId !== undefined) return input.taskId;
  return undefined;
}

// ── Status Normalization (in-progress ↔ in_progress) ───────────────────────────

const JSON_STATUS_TO_API: Record<string, string> = {
  'in-progress': 'in_progress',
  'todo': 'todo',
  'done': 'done',
  'blocked': 'blocked',
};

const API_STATUS_TO_JSON: Record<string, string> = {
  'in_progress': 'in-progress',
  'todo': 'todo',
  'done': 'done',
  'blocked': 'blocked',
  'cancelled': 'done', // API has cancelled, we map to done
  'review': 'in-progress', // API has review, we map to in-progress
};

/**
 * Normalize JSON status to API format.
 */
export function normalizeStatusToApi(status: string): string {
  return JSON_STATUS_TO_API[status] || status;
}

/**
 * Normalize API status to JSON format.
 */
export function normalizeStatusToJson(status: string): string {
  return API_STATUS_TO_JSON[status] || status;
}

/**
 * Validate if a status is a valid TaskStatus.
 */
export function isValidTaskStatus(status: string): status is TaskStatus {
  return ['todo', 'in-progress', 'done', 'blocked'].includes(status);
}
