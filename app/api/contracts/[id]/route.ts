import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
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
import { findContractTenantScoped } from "@/lib/server/catalog-tenant-scoped";
import { contractSchema } from "@/lib/validators/resource-finance";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const authResult = await authorizeRequest(request, { permission: "VIEW_TASKS" });
  if (authResult instanceof NextResponse) return authResult;
  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) return databaseUnavailable(runtime.dataMode);

  try {
    const { id } = await params;
    const workspaces = await accessibleWorkspaceIds(authResult.accessProfile);
    if (workspaces.length === 0) {
      return notFound("Contract not found");
    }
    // Tenant-scoping (аудит C2): Contract — вложенный ресурс (без прямого workspaceId,
    // только projectId→project.workspaceId), поэтому ограничиваем по воркспейсу
    // родительского project (план 1.1, шаг 6: валидация принадлежности родителя).
    // permission VIEW_TASKS проверяет право «смотреть задачи», но НЕ принадлежность
    // чужому воркспейсу — без этого фильтра чужой UUID открывает контракт любой
    // организации (IDOR). findFirst (НЕ findUnique): workspaceId не входит в
    // уникальный ключ Contract, фильтр возможен только через relation-where.
    const contract = await prisma.contract.findFirst({
      where: { id, project: { workspaceId: { in: workspaces } } },
      include: {
        project: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
      },
    });
    if (!contract) return notFound("Contract not found");
    return NextResponse.json(contract);
  } catch (error) {
    return serverError(error, "Failed to fetch contract.");
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const authResult = await authorizeRequest(request, { permission: "MANAGE_TASKS" });
  if (authResult instanceof NextResponse) return authResult;
  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) return databaseUnavailable(runtime.dataMode);

  try {
    const { id } = await params;
    const parsed = await validateBody(request, contractSchema.partial());
    if (isValidationError(parsed)) return parsed;

    const existing = await findContractTenantScoped(authResult.accessProfile, id);
    if (!existing) return notFound("Contract not found");

    const contract = await prisma.contract.update({
      where: { id },
      data: {
        ...parsed,
        ...(parsed.startDate ? { startDate: new Date(parsed.startDate) } : {}),
        ...(parsed.endDate ? { endDate: new Date(parsed.endDate) } : {}),
      },
      include: {
        project: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
      },
    });
    return NextResponse.json(contract);
  } catch (error) {
    if (isPrismaNotFoundError(error)) return notFound("Contract not found");
    return serverError(error, "Failed to update contract.");
  }
}
