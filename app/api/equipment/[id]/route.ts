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
import { findEquipmentTenantScoped } from "@/lib/server/catalog-tenant-scoped";
import { equipmentSchema } from "@/lib/validators/resource-finance";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const authResult = await authorizeRequest(request, { permission: "VIEW_TASKS" });
  if (authResult instanceof NextResponse) return authResult;
  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) return databaseUnavailable(runtime.dataMode);

  try {
    const { id } = await params;
    // Tenant-scoping (аудит C2): Equipment — вложенный ресурс (projectId nullable,
    // прямой связи с воркспейсом нет, только projectId→project.workspaceId), поэтому
    // ограничиваем по воркспейсу родительского project (план 1.1, шаг 9: валидация
    // принадлежности родителя). permission VIEW_TASKS проверяет право «смотреть
    // задачи», но НЕ принадлежность чужому воркспейсу — без этого фильтра чужой UUID
    // открывает оборудование любой организации (IDOR). findFirst (НЕ findUnique):
    // workspaceId не входит в уникальный ключ Equipment, фильтр возможен только через
    // relation-where. Нюанс nullable projectId: оборудование без project не имеет
    // tenant-связи → не возвращается (404, безопасный дефолт — нет доказательства
    // принадлежности актору, утечки нет).
    const workspaces = await accessibleWorkspaceIds(authResult.accessProfile);
    if (workspaces.length === 0) {
      return notFound("Equipment not found");
    }
    const equipment = await prisma.equipment.findFirst({
      where: { id, project: { workspaceId: { in: workspaces } } },
      include: {
        project: { select: { id: true, name: true } },
        assignments: {
          include: {
            project: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!equipment) return notFound("Equipment not found");
    return NextResponse.json(equipment);
  } catch (error) {
    return serverError(error, "Failed to fetch equipment.");
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const authResult = await authorizeRequest(request, { permission: "MANAGE_TASKS" });
  if (authResult instanceof NextResponse) return authResult;
  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) return databaseUnavailable(runtime.dataMode);

  try {
    const { id } = await params;
    const parsed = await validateBody(request, equipmentSchema.partial());
    if (isValidationError(parsed)) return parsed;

    const existing = await findEquipmentTenantScoped(authResult.accessProfile, id);
    if (!existing) return notFound("Equipment not found");

    const equipment = await prisma.equipment.update({
      where: { id },
      data: parsed,
      include: {
        project: { select: { id: true, name: true } },
      },
    });
    return NextResponse.json(equipment);
  } catch (error) {
    if (isPrismaNotFoundError(error)) return notFound("Equipment not found");
    return serverError(error, "Failed to update equipment.");
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const authResult = await authorizeRequest(request, { permission: "MANAGE_TASKS" });
  if (authResult instanceof NextResponse) return authResult;
  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) return databaseUnavailable(runtime.dataMode);

  try {
    const { id } = await params;
    const existing = await findEquipmentTenantScoped(authResult.accessProfile, id);
    if (!existing) return notFound("Equipment not found");

    await prisma.equipment.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (isPrismaNotFoundError(error)) return notFound("Equipment not found");
    return serverError(error, "Failed to delete equipment.");
  }
}
