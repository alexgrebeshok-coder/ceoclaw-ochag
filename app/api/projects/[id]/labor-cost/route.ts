/**
 * Project labor cost API
 * GET /api/projects/[id]/labor-cost
 */

import { NextRequest, NextResponse } from "next/server";
import { authorizeRequest } from "@/app/api/middleware/auth";
import { calculateProjectLaborCost } from "@/lib/finance/assignment-costing";
import { prisma } from "@/lib/prisma";
import { notFound, serverError } from "@/lib/server/api-utils";
import { accessibleWorkspaceIds } from "@/lib/server/tenant-scoped";

// GET /api/projects/[id]/labor-cost
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await authorizeRequest(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { id } = await params;

    // Tenant-scoping (аудит C2): project — корневой tenant-ресурс (прямой
    // workspaceId), поэтому ограничиваем по активному воркспейсу актора (план 1.1,
    // шаг 11: валидация принадлежности project). Роут прежде не требовал permission
    // в authorizeRequest и не делал tenant-фильтра — любой аутентифицированный
    // пользователь передавал чужой UUID и получал трудозатраты/ставки участников
    // чужой организации: calculateProjectLaborCost(id) звал prisma.project.findUnique
    // ({where:{id}}) без фильтра + resourceAssignment.findMany по task.projectId.
    // findFirst (НЕ findUnique): workspaceId не входит в уникальный ключ Project,
    // фильтр возможен только через findFirst. После валидации project id безопасно
    // передаётся в calculateProjectLaborCost (родитель провалидирован, как в шаге 10
    // gantt→buildProjectGanttSnapshot).
    const workspaces = await accessibleWorkspaceIds(authResult.accessProfile);
    if (workspaces.length === 0) {
      return notFound("Project not found");
    }
    const project = await prisma.project.findFirst({
      where: { id, workspaceId: { in: workspaces } },
      select: { id: true },
    });

    if (!project) {
      return notFound("Project not found");
    }

    const cost = await calculateProjectLaborCost(id);
    return NextResponse.json(cost);
  } catch (error) {
    return serverError(error, "Failed to calculate labor cost");
  }
}
