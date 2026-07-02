import {
  AgentStatus,
  ApprovalStatus,
  RoleSlug,
  TaskStatus,
} from "@prisma/client";

export function coerceTaskStatus(
  value: unknown,
  fallback: TaskStatus = TaskStatus.todo
): TaskStatus {
  if (typeof value !== "string") {
    return fallback;
  }

  const normalized = value.replace(/-/g, "_");

  if (normalized === "completed") {
    return TaskStatus.done;
  }

  if ((Object.values(TaskStatus) as string[]).includes(normalized)) {
    return normalized as TaskStatus;
  }

  return fallback;
}

export function coerceAgentStatus(
  value: unknown,
  fallback: AgentStatus = AgentStatus.idle
): AgentStatus {
  if (typeof value !== "string") {
    return fallback;
  }

  if ((Object.values(AgentStatus) as string[]).includes(value)) {
    return value as AgentStatus;
  }

  return fallback;
}

export function coerceApprovalStatus(
  value: unknown,
  fallback: ApprovalStatus = ApprovalStatus.pending
): ApprovalStatus {
  if (typeof value !== "string") {
    return fallback;
  }

  if ((Object.values(ApprovalStatus) as string[]).includes(value)) {
    return value as ApprovalStatus;
  }

  return fallback;
}

export function coerceRoleSlug(value: unknown): RoleSlug | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  if ((Object.values(RoleSlug) as string[]).includes(value)) {
    return value as RoleSlug;
  }

  return undefined;
}

export { AgentStatus, ApprovalStatus, RoleSlug, TaskStatus };
