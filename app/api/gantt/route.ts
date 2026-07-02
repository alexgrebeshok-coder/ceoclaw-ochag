import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import { prisma } from "@/lib/prisma";
import { buildProjectGanttSnapshot } from "@/lib/scheduling/gantt-payload";
import { databaseUnavailable, notFound, serverError } from "@/lib/server/api-utils";
import { accessibleWorkspaceIds } from "@/lib/server/tenant-scoped";
import { getServerRuntimeState } from "@/lib/server/runtime-mode";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authResult = await authorizeRequest(request, {
    permission: "VIEW_TASKS",
  });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) {
    return databaseUnavailable(runtime.dataMode);
  }

  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId")?.trim() || null;

  try {
    // Tenant-scoping (аудит C2): project — корневой tenant-ресурс (прямой
    // workspaceId), поэтому ограничиваем по активному воркспейсу актора (план 1.1,
    // шаг 12: валидация принадлежности project). До фикса findUnique({where:{id:
    // projectId}}) без фильтра + findMany без workspaceId-фильтра → любой
    // аутентифицированный пользователь передавал чужой UUID (или вообще без
    // projectId) и получал gantt-снапшоты чужой организации (buildProjectGanttSnapshot
    // звался для непровалидированных project). findFirst (НЕ findUnique):
    // workspaceId не входит в уникальный ключ Project, фильтр возможен только через
    // findFirst. findMany также ограничен workspaceId — иначе no-projectId списывал
    // gantt всех tenant'ов. После валидации project id безопасно в findMany/snapshot.
    const workspaces = await accessibleWorkspaceIds(authResult.accessProfile);
    if (workspaces.length === 0) {
      return NextResponse.json({ projects: [], tasks: [], dependencies: [] });
    }

    if (projectId) {
      const project = await prisma.project.findFirst({
        where: { id: projectId, workspaceId: { in: workspaces } },
        select: { id: true },
      });

      if (!project) {
        return notFound("Project not found");
      }
    }

    const projects = await prisma.project.findMany({
      where: {
        ...(projectId ? { id: projectId } : {}),
        workspaceId: { in: workspaces },
      },
      select: { id: true },
      orderBy: { start: "asc" },
    });

    const snapshots = (
      await Promise.all(projects.map((project) => buildProjectGanttSnapshot(project.id)))
    ).filter((snapshot): snapshot is NonNullable<typeof snapshot> => Boolean(snapshot));

    return NextResponse.json({
      projects: snapshots.map((snapshot) => snapshot.project),
      tasks: snapshots.flatMap((snapshot) => snapshot.tasks),
      dependencies: snapshots.flatMap((snapshot) => snapshot.dependencies),
    });
  } catch (error) {
    console.error("[Gantt API] Error:", error);
    return serverError(error, "Failed to load gantt data.");
  }
}
