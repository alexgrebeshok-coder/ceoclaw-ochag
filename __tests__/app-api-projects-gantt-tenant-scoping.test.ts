import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/projects/[id]/gantt — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `prisma.project.findUnique({ where: { id } })` без фильтра по воркспейсу
 * → любой аутентифицированный пользователь получал gantt-снапшот чужой организации
 * по UUID (buildProjectGanttSnapshot(id) звался для непровалидированного project).
 * После фикса: `findFirst({ where: { id, workspaceId: { in: <активные> } } })`.
 * Project — корневой tenant-ресурс (прямой workspaceId), как в шаге 1 (projects/[id]).
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора, чужой project → 404 (buildProjectGanttSnapshot НЕ зовётся),
 * свой → 200 (gantt-снапшот возвращён; composition root доходит до NextResponse.json).
 * findFirst замокан так, чтобы честно применять workspaceId-фильтр — как БД.
 *
 * Write-точка PATCH (task.findUnique where:{id:taskId} @ L85) — отдельный IDOR-write,
 * вне этого шага: здесь покрыт только GET.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  projectFindFirst: vi.fn(),
  buildProjectGanttSnapshot: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: {
      findFirst: mocks.projectFindFirst,
    },
  },
}));
vi.mock("@/lib/scheduling/gantt-payload", () => ({
  buildProjectGanttSnapshot: mocks.buildProjectGanttSnapshot,
}));
vi.mock("@/lib/scheduling/auto-schedule", () => ({
  autoScheduleTasks: vi.fn(),
}));
vi.mock("@/lib/scheduling/service", () => ({
  getProjectSchedulingContext: vi.fn(),
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/projects/[id]/gantt/route";

type FindFirstArgs = {
  where: { id: string; workspaceId?: { in: string[] } };
};

/** Имитация строк БД: project-1 ∈ executive, project-2 ∈ delivery. */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "project-1": { id: "project-1", workspaceId: "executive" },
  "project-2": { id: "project-2", workspaceId: "delivery" },
};

const GANTT_SNAPSHOT = {
  projectId: "project-1",
  tasks: [],
  dependencies: [],
  projectStart: "2026-06-01",
  projectEnd: "2026-12-01",
};

function authContext(workspaceId: string | undefined) {
  return {
    accessProfile: {
      organizationSlug: "ceoclaw-demo",
      userId: "user-1",
      name: "Test",
      role: "PM",
      workspaceId,
    },
    workspace: { id: workspaceId ?? "executive" },
  };
}

function getRequest(id: string) {
  return new NextRequest(
    new Request(`http://localhost/api/projects/${id}/gantt`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("projects/[id]/gantt GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр, как БД: чужой воркспейс → null.
    mocks.projectFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? { id: record.id } : null;
    });
    mocks.buildProjectGanttSnapshot.mockResolvedValue(GANTT_SNAPSHOT);
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом, gantt НЕ строится", async () => {
    // Актор в executive запрашивает gantt для project-2 ∈ delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("project-2"), context("project-2"));

    expect(res.status).toBe(404);
    // Ключевое: where содержит workspaceId активного воркспейса (executive),
    // а НЕ delivery — чужие данные отфильтрованы на уровне запроса.
    expect(mocks.projectFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "project-2",
          workspaceId: { in: ["executive"] },
        }),
      })
    );
    // composition root не доходит до построения снапшота — чужой project отсеян.
    expect(mocks.buildProjectGanttSnapshot).not.toHaveBeenCalled();
  });

  it("свой workspace → 200, gantt-снапшот возвращён (wiring end-to-end)", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("project-1"), context("project-1"));

    expect(res.status).toBe(200);
    expect(mocks.projectFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "project-1",
          workspaceId: { in: ["executive"] },
        }),
      })
    );
    // composition root доходит до построения снапшота с провалидированным id.
    expect(mocks.buildProjectGanttSnapshot).toHaveBeenCalledWith("project-1");
    const body = await res.json();
    expect(body).toEqual(GANTT_SNAPSHOT);
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("project-1"), context("project-1"));

    expect(res.status).toBe(404);
    expect(mocks.projectFindFirst).not.toHaveBeenCalled();
    expect(mocks.buildProjectGanttSnapshot).not.toHaveBeenCalled();
  });
});
