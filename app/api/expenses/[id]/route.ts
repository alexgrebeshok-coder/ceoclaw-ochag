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
  notFound,
  serverError,
} from "@/lib/server/api-utils";
import { getServerRuntimeState } from "@/lib/server/runtime-mode";
import { accessibleWorkspaceIds } from "@/lib/server/tenant-scoped";
import { findExpenseTenantScoped } from "@/lib/server/catalog-tenant-scoped";
import { updateExpenseSchema } from "@/lib/validators/expense";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const authResult = await authorizeRequest(request, { permission: "VIEW_TASKS" });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) {
    return databaseUnavailable(runtime.dataMode);
  }

  try {
    const { id } = await params;
    const workspaces = await accessibleWorkspaceIds(authResult.accessProfile);
    if (workspaces.length === 0) {
      return notFound("Expense not found");
    }
    // Tenant-scoping (аудит C2): Expense — вложенный ресурс (без прямого workspaceId,
    // только projectId→project.workspaceId), поэтому ограничиваем по воркспейсу
    // родительского project (план 1.1, шаг 7: валидация принадлежности родителя).
    // permission VIEW_TASKS проверяет право «смотреть задачи», но НЕ принадлежность
    // чужому воркспейсу — без этого фильтра чужой UUID открывает расход любой
    // организации (IDOR). findFirst (НЕ findUnique): workspaceId не входит в
    // уникальный ключ Expense, фильтр возможен только через relation-where.
    const expense = await prisma.expense.findFirst({
      where: { id, project: { workspaceId: { in: workspaces } } },
      include: {
        project: {
          select: { id: true, name: true },
        },
        category: {
          select: { id: true, name: true, code: true, color: true },
        },
        supplier: {
          select: { id: true, name: true },
        },
        task: {
          select: { id: true, title: true },
        },
        equipment: {
          select: { id: true, name: true },
        },
      },
    });

    if (!expense) {
      return notFound("Expense not found");
    }

    return NextResponse.json(expense);
  } catch (error) {
    return serverError(error, "Failed to fetch expense.");
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const authResult = await authorizeRequest(request, { permission: "MANAGE_TASKS" });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const { id } = await params;

  // Granular RBAC (пилот): update расхода (Фаза 2 §5.2).
  const granularAllowed = await PermissionManager.canUpdate(
    authResult.accessProfile.userId,
    "expense",
    id,
    "user",
  );
  if (!granularAllowed) {
    return jsonError(403, "PERMISSION_DENIED", "Granular RBAC: action not permitted.");
  }

  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) {
    return databaseUnavailable(runtime.dataMode);
  }

  try {
    const data = await validateBody(request, updateExpenseSchema);
    if (isValidationError(data)) {
      return data;
    }

    const existing = await findExpenseTenantScoped(authResult.accessProfile, id, {
      id: true,
      projectId: true,
    });
    if (!existing) {
      return notFound("Expense not found");
    }

    const expense = await prisma.expense.update({
      where: { id },
      data: {
        ...data,
        ...(data.date ? { date: new Date(data.date) } : {}),
      },
      include: {
        project: {
          select: { id: true, name: true },
        },
        category: {
          select: { id: true, name: true, code: true, color: true },
        },
        supplier: {
          select: { id: true, name: true },
        },
        task: {
          select: { id: true, title: true },
        },
        equipment: {
          select: { id: true, name: true },
        },
      },
    });

    // Audit: update расхода (Фаза 2 §5.2). logWithActor swallow'ит ошибки.
    await AuditLogger.logWithActor({
      action: "expense:update",
      resourceType: "expense",
      resourceId: expense.id,
      projectId: expense.projectId,
      workspaceId: authResult.accessProfile.workspaceId,
      actorId: authResult.accessProfile.userId,
      actorType: "user",
      status: "success",
      resultJson: { amount: expense.amount, status: expense.status },
    });

    return NextResponse.json(expense);
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      return notFound("Expense not found");
    }
    return serverError(error, "Failed to update expense.");
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const authResult = await authorizeRequest(request, { permission: "MANAGE_TASKS" });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const { id } = await params;

  // Granular RBAC (пилот): delete расхода (Фаза 2 §5.2).
  const granularAllowed = await PermissionManager.canDelete(
    authResult.accessProfile.userId,
    "expense",
    id,
    "user",
  );
  if (!granularAllowed) {
    return jsonError(403, "PERMISSION_DENIED", "Granular RBAC: action not permitted.");
  }

  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) {
    return databaseUnavailable(runtime.dataMode);
  }

  try {
    const existing = await findExpenseTenantScoped(authResult.accessProfile, id);
    if (!existing) {
      return notFound("Expense not found");
    }

    // Audit ДО удаления — id ещё валиден (Фаза 2 §5.2.3).
    await AuditLogger.logWithActor({
      action: "expense:delete",
      resourceType: "expense",
      resourceId: id,
      workspaceId: authResult.accessProfile.workspaceId,
      actorId: authResult.accessProfile.userId,
      actorType: "user",
      status: "success",
    });

    await prisma.expense.delete({
      where: { id },
    });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      return notFound("Expense not found");
    }
    return serverError(error, "Failed to delete expense.");
  }
}
