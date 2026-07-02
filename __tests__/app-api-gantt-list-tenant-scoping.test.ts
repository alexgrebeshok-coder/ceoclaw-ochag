import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/gantt (топ-level список) — Волна 1, аудит C2 (IDOR).
 *
 * До фикса: `prisma.project.findUnique({ where: { id: projectId } })` без фильтра
 * по воркспейсу + `findMany` без workspaceId-фильтра → любой аутентифицированный
 * пользователь передавал чужой UUID (или вообще без projectId) и получал
 * gantt-снапшоты чужой организации (buildProjectGanttSnapshot звался для
 * непровалидированных project). После фикса: findFirst/findMany с
 * `workspaceId: { in: <активные> }`. Project — корневой tenant-ресурс (прямой
 * workspaceId), как в шаге 1 (projects/[id]) и шаге 10 (projects/[id]/gantt).
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора; чужой project → 404 (snapshot НЕ строится); свой project →
 * 200 (composition root доходит до NextResponse.json); без projectId — findMany
 * возвращает только свои project'ы (чужие отсеяны на уровне запроса); без ws —
 * пустой результат без запроса к БД. findFirst/findMany замоканы так, чтобы честно
 * применять workspaceId-фильтр — как БД.
 *
 * Списочный роут GET-only (write-точек нет) — отдельного IDOR-write здесь нет.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  projectFindFirst: vi.fn(),
  projectFindMany: vi.fn(),
  buildProjectGanttSnapshot: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: {
      findFirst: mocks.projectFindFirst,
      findMany: mocks.projectFindMany,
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

import { GET } from "@/app/api/gantt/route";

type FindFirstArgs = {
  where: { id: string; workspaceId?: { in: string[] } };
};
type FindManyArgs = {
  where: { id?: string; workspaceId?: { in: string[] } };
};

/** Имитация строк БД: project-1 ∈ executive, project-2 ∈ delivery. */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "project-1": { id: "project-1", workspaceId: "executive" },
  "project-2": { id: "project-2", workspaceId: "delivery" },
};

function snapshotFor(id: string) {
  return {
    project: { id, name: `Project ${id}` },
    tasks: [],
    dependencies: [],
  };
}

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

function getRequest(projectId: string | null) {
  const url =
    projectId != null
      ? `http://localhost/api/gantt?projectId=${projectId}`
      : "http://localhost/api/gantt";
  return new NextRequest(new Request(url, { method: "GET" }));
}

describe("gantt (list) GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр, как БД: чужой воркспейс → null.
    mocks.projectFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? { id: record.id } : null;
    });
    // findMany честно применяет workspaceId-фильтр: возвращает только project'ы,
    // чей workspaceId ∈ where.workspaceId.in (как БД отсекает чужие tenant'ы).
    mocks.projectFindMany.mockImplementation(async (args: FindManyArgs) => {
      const allowed = args.where?.workspaceId?.in ?? [];
      const idFilter = args.where?.id;
      return Object.values(STORE)
        .filter((r) => allowed.includes(r.workspaceId))
        .filter((r) => (idFilter ? r.id === idFilter : true))
        .map((r) => ({ id: r.id }));
    });
    mocks.buildProjectGanttSnapshot.mockImplementation(async (id: string) =>
      snapshotFor(id)
    );
  });

  it("чужой projectId → 404, where ограничен активным воркспейсом, snapshot НЕ строится", async () => {
    // Актор в executive запрашивает gantt для project-2 ∈ delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("project-2"));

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
    // composition root не доходит до findMany/snapshot — чужой project отсеян.
    expect(mocks.projectFindMany).not.toHaveBeenCalled();
    expect(mocks.buildProjectGanttSnapshot).not.toHaveBeenCalled();
  });

  it("свой projectId → 200, gantt-снапшот возвращён (wiring end-to-end)", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("project-1"));

    expect(res.status).toBe(200);
    expect(mocks.projectFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "project-1",
          workspaceId: { in: ["executive"] },
        }),
      })
    );
    expect(mocks.projectFindMany).toHaveBeenCalledWith(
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
    expect(body.projects).toEqual([{ id: "project-1", name: "Project project-1" }]);
    expect(body.tasks).toEqual([]);
    expect(body.dependencies).toEqual([]);
  });

  it("без projectId → 200, findMany возвращает только свои project'ы (чужой отсеян)", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest(null));

    expect(res.status).toBe(200);
    // findMany где ОБЯЗАНО содержать workspaceId.in активного воркспейса —
    // иначе no-projectId списывал бы gantt всех tenant'ов (главный IDOR этого роута).
    expect(mocks.projectFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          workspaceId: { in: ["executive"] },
        }),
      })
    );
    // findFirst (валидация конкретного project) не зовётся — projectId нет.
    expect(mocks.projectFindFirst).not.toHaveBeenCalled();
    // snapshot строится только для project-1 (executive); project-2 (delivery)
    // отсеян findMany — значит buildProjectGanttSnapshot не получил чужой id.
    expect(mocks.buildProjectGanttSnapshot).toHaveBeenCalledTimes(1);
    expect(mocks.buildProjectGanttSnapshot).toHaveBeenCalledWith("project-1");
    expect(mocks.buildProjectGanttSnapshot).not.toHaveBeenCalledWith("project-2");
  });

  it("без воркспейса в профиле → 200 пустой без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("project-1"));

    expect(res.status).toBe(200);
    expect(mocks.projectFindFirst).not.toHaveBeenCalled();
    expect(mocks.projectFindMany).not.toHaveBeenCalled();
    expect(mocks.buildProjectGanttSnapshot).not.toHaveBeenCalled();
    const body = await res.json();
    expect(body).toEqual({ projects: [], tasks: [], dependencies: [] });
  });
});
