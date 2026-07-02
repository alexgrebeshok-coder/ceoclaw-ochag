import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import { AuditLogger } from "@/lib/audit";
import { jsonError } from "@/lib/server/api-utils";
import { PermissionManager } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { isValidationError, validateBody } from "@/lib/server/api-validation";
import {
  calculateProjectHealth,
  calculateProjectProgress,
  databaseUnavailable,
  isPrismaNotFoundError,
  normalizeProjectStatus,
  notFound,
  serverError,
} from "@/lib/server/api-utils";
import { getServerRuntimeState } from "@/lib/server/runtime-mode";
import { accessibleWorkspaceIds } from "@/lib/server/tenant-scoped";
import { updateProjectSchema } from "@/lib/validators/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

type ProjectTaskRecord = Record<string, unknown> & {
  assignee?: {
    id: string;
    name: string;
    initials?: string | null;
  } | null;
};

type ProjectDocumentRecord = Record<string, unknown> & {
  owner?: {
    id: string;
    name: string;
    initials?: string | null;
  } | null;
};

type ProjectRouteRecord = Record<string, unknown> & {
  tasks?: ProjectTaskRecord[];
  team?: Array<Record<string, unknown>>;
  risks?: Array<Record<string, unknown>>;
  milestones?: Array<Record<string, unknown>>;
  documents?: ProjectDocumentRecord[];
};

function mapProjectRecord(project: ProjectRouteRecord) {
  const {
    tasks,
    team,
    risks,
    milestones,
    documents,
    ...rest
  } = project;

  return {
    ...rest,
    tasks: (tasks ?? []).map((task) => ({
      ...task,
      assignee: task.assignee ?? null,
    })),
    team: team ?? [],
    risks: risks ?? [],
    milestones: milestones ?? [],
    documents: (documents ?? []).map((document) => ({
      ...document,
      owner: document.owner ?? null,
    })),
  };
}

export async function GET(_request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const authResult = await authorizeRequest(_request);
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  try {
    const runtime = getServerRuntimeState();

        if (!runtime.databaseConfigured) {
      return databaseUnavailable(runtime.dataMode);
    }

    const { id } = await params;
    const workspaces = await accessibleWorkspaceIds(authResult.accessProfile);
    if (workspaces.length === 0) {
      return notFound("Project not found");
    }
    // Tenant-scoping (аудит C2): ограничиваем активным воркспейсом актора —
    // иначе чужой UUID открывает проект любой организации (IDOR).
    const project = await prisma.project.findFirst({
      where: { id, workspaceId: { in: workspaces } },
      include: {
        tasks: {
          include: {
            assignee: {
              select: { id: true, name: true, initials: true },
            },
          },
          orderBy: [{ order: "asc" }, { dueDate: "asc" }],
        },
        team: {
          orderBy: { name: "asc" },
        },
        risks: {
          orderBy: { severity: "desc" },
        },
        milestones: {
          orderBy: { date: "asc" },
        },
        documents: {
          include: {
            owner: {
              select: { id: true, name: true, initials: true },
            },
          },
          orderBy: { updatedAt: "desc" },
        },
      },
    });

    if (!project) {
      return notFound("Project not found");
    }

    return NextResponse.json({
      ...mapProjectRecord(project),
      progress: calculateProjectProgress({
        progress: project.progress,
        tasks: project.tasks,
      }),
      health: calculateProjectHealth({
        health: project.health,
        risks: project.risks,
      }),
    });
  } catch (error) {
    return serverError(error, "Failed to load project.");
  }
}

export async function PUT(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const authResult = await authorizeRequest(request);
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const { id } = await params;

  // Granular RBAC (пилот): update требует resourceId = id проекта (Фаза 2 §5.2).
  const granularAllowed = await PermissionManager.canUpdate(
    authResult.accessProfile.userId,
    "project",
    id,
    "user",
  );
  if (!granularAllowed) {
    return jsonError(403, "PERMISSION_DENIED", "Granular RBAC: action not permitted.");
  }

  try {
    const runtime = getServerRuntimeState();

        if (!runtime.databaseConfigured) {
      return databaseUnavailable(runtime.dataMode);
    }
    const parsed = await validateBody(request, updateProjectSchema);
    if (isValidationError(parsed)) {
      return parsed;
    }

    const {
      budgetFact,
      budgetPlan,
      description,
      direction,
      end,
      health,
      location,
      name,
      priority,
      progress,
      start,
      status,
      teamIds,
    } = parsed;

    const project = await prisma.project.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
        ...(normalizeProjectStatus(status) && {
          status: normalizeProjectStatus(status),
        }),
        ...(direction !== undefined && { direction }),
        ...(priority !== undefined && { priority }),
        ...(health !== undefined && { health }),
        ...(progress !== undefined && {
          progress,
        }),
        ...(budgetPlan !== undefined && {
          budgetPlan,
        }),
        ...(budgetFact !== undefined && {
          budgetFact,
        }),
        ...(start !== undefined && { start: new Date(start) }),
        ...(end !== undefined && { end: new Date(end) }),
        ...(location !== undefined && { location }),
        ...(teamIds && {
          team: {
            set: teamIds.map((teamId) => ({ id: teamId })),
          },
        }),
        updatedAt: new Date(),
      },
      include: {
        tasks: {
          include: {
            assignee: {
              select: { id: true, name: true, initials: true },
            },
          },
          orderBy: [{ order: "asc" }, { dueDate: "asc" }],
        },
        team: {
          orderBy: { name: "asc" },
        },
        risks: {
          orderBy: { severity: "desc" },
        },
        milestones: {
          orderBy: { date: "asc" },
        },
        documents: {
          include: {
            owner: {
              select: { id: true, name: true, initials: true },
            },
          },
          orderBy: { updatedAt: "desc" },
        },
      },
    });

    // Audit: update проекта (Фаза 2 §5.2). logWithActor swallow'ит ошибки.
    await AuditLogger.logWithActor({
      action: "project:update",
      resourceType: "project",
      resourceId: project.id,
      projectId: project.id,
      workspaceId: authResult.accessProfile.workspaceId,
      actorId: authResult.accessProfile.userId,
      actorType: "user",
      status: "success",
      resultJson: { name: project.name },
    });

    return NextResponse.json({
      ...mapProjectRecord(project),
      progress: calculateProjectProgress({
        progress: project.progress,
        tasks: project.tasks,
      }),
      health: calculateProjectHealth({
        health: project.health,
        risks: project.risks,
      }),
    });
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      return notFound("Project not found");
    }

    return serverError(error, "Failed to update project.");
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const authResult = await authorizeRequest(_request);
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const { id } = await params;

  // Granular RBAC (пилот): delete проекта (Фаза 2 §5.2).
  const granularAllowed = await PermissionManager.canDelete(
    authResult.accessProfile.userId,
    "project",
    id,
    "user",
  );
  if (!granularAllowed) {
    return jsonError(403, "PERMISSION_DENIED", "Granular RBAC: action not permitted.");
  }

  try {
    const runtime = getServerRuntimeState();

        if (!runtime.databaseConfigured) {
      return databaseUnavailable(runtime.dataMode);
    }

    // Audit ДО удаления — id ещё валиден (Фаза 2 §5.2.3). logWithActor swallow'ит ошибки.
    await AuditLogger.logWithActor({
      action: "project:delete",
      resourceType: "project",
      resourceId: id,
      projectId: id,
      workspaceId: authResult.accessProfile.workspaceId,
      actorId: authResult.accessProfile.userId,
      actorType: "user",
      status: "success",
    });

    await prisma.project.delete({
      where: { id },
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      return notFound("Project not found");
    }

    return serverError(error, "Failed to delete project.");
  }
}
