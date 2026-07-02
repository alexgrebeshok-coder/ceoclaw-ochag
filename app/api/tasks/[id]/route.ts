import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import { AuditLogger } from "@/lib/audit";
import { jsonError } from "@/lib/server/api-utils";
import { PermissionManager } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { isValidationError, validateBody } from "@/lib/server/api-validation";
import {
  databaseUnavailable,
  isPrismaNotFoundError,
  normalizeTaskStatus,
  notFound,
  serverError,
} from "@/lib/server/api-utils";
import { getServerRuntimeState } from "@/lib/server/runtime-mode";
import { accessibleWorkspaceIds } from "@/lib/server/tenant-scoped";
import { findTaskTenantScoped } from "@/lib/server/catalog-tenant-scoped";
import { enrichTaskWithDependencyInsights } from "@/lib/tasks/dependency-insights";
import { updateTaskSchema } from "@/lib/validators/task";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const authResult = await authorizeRequest(_request, {
    permission: "VIEW_TASKS",
  });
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
      return notFound("Task not found");
    }
    // Tenant-scoping (аудит C2): Task — вложенный ресурс (без прямого workspaceId,
    // только projectId→project.workspaceId), поэтому ограничиваем по воркспейсу
    // родительского project (план 1.1, шаг 4: валидация принадлежности родителя).
    // permission VIEW_TASKS проверяет право «смотреть задачи», но НЕ принадлежность
    // чужому воркспейсу — без этого фильтра чужой UUID открывает задачу любой
    // организации (IDOR). findFirst (НЕ findUnique): workspaceId не входит в
    // уникальный ключ Task, фильтр возможен только через relation-where.
    const task = await prisma.task.findFirst({
      where: { id, project: { workspaceId: { in: workspaces } } },
      include: {
        project: {
          select: { id: true, name: true, direction: true },
        },
        assignee: {
          select: { id: true, name: true, initials: true },
        },
        dependencies: {
          select: {
            id: true,
            type: true,
            dependsOnTask: {
              select: {
                id: true,
                title: true,
                status: true,
                dueDate: true,
              },
            },
          },
        },
      },
    });

    if (!task) {
      return notFound("Task not found");
    }

    const projectEdges = await prisma.taskDependency.findMany({
      where: {
        task: { projectId: task.projectId },
        dependsOnTask: { projectId: task.projectId },
      },
      select: {
        taskId: true,
        dependsOnTaskId: true,
        task: {
          select: {
            projectId: true,
          },
        },
      },
    });

    const enrichedTask = enrichTaskWithDependencyInsights(
      {
        ...task,
        dependencies: task.dependencies.map((dependency) => ({
          id: dependency.id,
          type: dependency.type,
          task: dependency.dependsOnTask,
        })),
      },
      projectEdges.map((edge) => ({
        taskId: edge.taskId,
        dependsOnTaskId: edge.dependsOnTaskId,
        projectId: edge.task.projectId,
      }))
    );

    return NextResponse.json({
      ...enrichedTask,
      dependencies: undefined,
    });
  } catch (error) {
    return serverError(error, "Failed to load task.");
  }
}

export async function PUT(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const authResult = await authorizeRequest(request, {
    permission: "VIEW_TASKS",
  });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const { id } = await params;

  // Granular RBAC (пилот): update задачи. Coarse VIEW_TASKS проходит даже для read-only
  // ролей — здесь granular даёт точность, которой нет у coarse (Фаза 2 §5.2 / §1.4).
  const granularAllowed = await PermissionManager.canUpdate(
    authResult.accessProfile.userId,
    "task",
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

    const parsed = await validateBody(request, updateTaskSchema);
    if (isValidationError(parsed)) {
      return parsed;
    }

    const { assigneeId, description, dueDate, order, priority, status, title } = parsed;
    const nextStatus = normalizeTaskStatus(status);

    const workspaces = await accessibleWorkspaceIds(authResult.accessProfile);
    if (workspaces.length === 0) {
      return notFound("Task not found");
    }

    // Tenant-scoping (Write-IDOR): findFirst перед мутацией — чужой UUID → 404, update не выполняется.
    const scopedTask = await findTaskTenantScoped(authResult.accessProfile, id, {
      id: true,
      projectId: true,
      status: true,
      percentComplete: true,
    });
    if (!scopedTask) {
      return notFound("Task not found");
    }

    const currentTask:
      | {
          id: string;
          projectId: string;
          status: string;
          percentComplete: number | null;
        }
      | null = scopedTask;
    let orderUpdate: Record<string, unknown> = {};
    let statusProgressUpdate: Record<string, unknown> = {};
    if (nextStatus) {
      if (currentTask.status !== nextStatus) {
        const maxOrder = await prisma.task.aggregate({
          where: {
            projectId: currentTask.projectId,
            status: nextStatus,
          },
          _max: { order: true },
        });

        orderUpdate = { order: (maxOrder._max?.order ?? -1) + 1 };
      }

      if (nextStatus === "done") {
        statusProgressUpdate = { percentComplete: 100 };
      } else if (currentTask.status === "done" && currentTask.percentComplete === 100) {
        statusProgressUpdate =
          nextStatus === "in_progress"
            ? { percentComplete: 50 }
            : { percentComplete: 0 };
      }
    }

    const task = await prisma.task.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(description !== undefined && { description }),
        ...(nextStatus && { status: nextStatus, ...orderUpdate, ...statusProgressUpdate }),
        ...(priority !== undefined && { priority }),
        ...(assigneeId !== undefined && { assigneeId }),
        ...(dueDate !== undefined && { dueDate: new Date(dueDate) }),
        ...(order !== undefined && { order }),
        ...(nextStatus === "done"
          ? { completedAt: new Date() }
          : nextStatus
            ? { completedAt: null }
            : {}),
        updatedAt: new Date(),
      },
      include: {
        project: {
          select: { id: true, name: true, direction: true },
        },
        assignee: {
          select: { id: true, name: true, initials: true },
        },
      },
    });

    // Audit: update задачи (Фаза 2 §5.2). logWithActor swallow'ит ошибки.
    await AuditLogger.logWithActor({
      action: "task:update",
      resourceType: "task",
      resourceId: task.id,
      projectId: task.projectId,
      workspaceId: authResult.accessProfile.workspaceId,
      actorId: authResult.accessProfile.userId,
      actorType: "user",
      status: "success",
      resultJson: { title: task.title, status: task.status },
    });

    return NextResponse.json({
      ...task,
      project: task.project,
      assignee: task.assignee,
    });
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      return notFound("Task not found");
    }

    return serverError(error, "Failed to update task.");
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const authResult = await authorizeRequest(_request, {
    permission: "VIEW_TASKS",
  });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const { id } = await params;

  // Granular RBAC (пилот): delete задачи. Coarse VIEW_TASKS проходит для read-only —
  // granular блокирует (Фаза 2 §5.2).
  const granularAllowed = await PermissionManager.canDelete(
    authResult.accessProfile.userId,
    "task",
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

    const scopedTask = await findTaskTenantScoped(authResult.accessProfile, id, { id: true });
    if (!scopedTask) {
      return notFound("Task not found");
    }

    // Audit ДО удаления — id ещё валиден (Фаза 2 §5.2.3).
    await AuditLogger.logWithActor({
      action: "task:delete",
      resourceType: "task",
      resourceId: id,
      workspaceId: authResult.accessProfile.workspaceId,
      actorId: authResult.accessProfile.userId,
      actorType: "user",
      status: "success",
    });

    await prisma.task.delete({
      where: { id },
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      return notFound("Task not found");
    }

    return serverError(error, "Failed to delete task.");
  }
}
