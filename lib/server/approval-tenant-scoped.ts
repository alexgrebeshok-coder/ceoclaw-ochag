import type { Approval, Prisma } from "@prisma/client";

import type { AccessProfile } from "@/lib/auth/access-profile";
import { prisma } from "@/lib/db";
import { accessibleWorkspaceIds } from "@/lib/server/tenant-scoped";

type ApprovalLike = Pick<Approval, "entityType" | "entityId" | "metadata">;

function parseWorkflowRunId(metadata: string | null): string | null {
  if (!metadata) return null;
  try {
    const parsed = JSON.parse(metadata) as { workflowRunId?: unknown };
    return typeof parsed.workflowRunId === "string" && parsed.workflowRunId
      ? parsed.workflowRunId
      : null;
  } catch {
    return null;
  }
}

/**
 * Approval — глобальная сущность без workspaceId. Tenant-привязка через
 * entityType + entityId (или metadata.workflowRunId). Без доказуемой связи
 * с воркспейсом актора → deny (404), как nullable projectId у Equipment.
 */
export async function approvalBelongsToWorkspaces(
  approval: ApprovalLike,
  workspaceIds: string[]
): Promise<boolean> {
  if (workspaceIds.length === 0) return false;

  const { entityType, entityId } = approval;
  const wsFilter = { in: workspaceIds };

  switch (entityType) {
    case "project": {
      if (!entityId) return false;
      return !!(await prisma.project.findFirst({
        where: { id: entityId, workspaceId: wsFilter },
        select: { id: true },
      }));
    }
    case "task": {
      if (!entityId) return false;
      return !!(await prisma.task.findFirst({
        where: { id: entityId, project: { workspaceId: wsFilter } },
        select: { id: true },
      }));
    }
    case "risk": {
      if (!entityId) return false;
      return !!(await prisma.risk.findFirst({
        where: { id: entityId, project: { workspaceId: wsFilter } },
        select: { id: true },
      }));
    }
    case "work_report": {
      if (!entityId) return false;
      return !!(await prisma.workReport.findFirst({
        where: { id: entityId, project: { workspaceId: wsFilter } },
        select: { id: true },
      }));
    }
    case "orchestration_workflow_run": {
      const runId = entityId ?? parseWorkflowRunId(approval.metadata);
      if (!runId) return false;
      return !!(await prisma.workflowRun.findFirst({
        where: { id: runId, workspaceId: wsFilter },
        select: { id: true },
      }));
    }
    case "ai_run": {
      if (!entityId) return false;
      const ledger = await prisma.aiRunLedger.findFirst({
        where: { id: entityId },
        select: { projectId: true, agentId: true },
      });
      if (!ledger) return false;
      if (ledger.projectId) {
        return !!(await prisma.project.findFirst({
          where: { id: ledger.projectId, workspaceId: wsFilter },
          select: { id: true },
        }));
      }
      if (ledger.agentId) {
        return !!(await prisma.agent.findFirst({
          where: { id: ledger.agentId, workspaceId: wsFilter },
          select: { id: true },
        }));
      }
      return false;
    }
    default:
      return false;
  }
}

export async function findApprovalTenantScoped<T extends Prisma.ApprovalInclude>(
  profile: AccessProfile,
  id: string,
  include: T
): Promise<Prisma.ApprovalGetPayload<{ include: T }> | null> {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  const approval = await prisma.approval.findUnique({
    where: { id },
    include,
  });
  if (!approval) return null;

  const belongs = await approvalBelongsToWorkspaces(approval, workspaceIds);
  return belongs ? approval : null;
}
