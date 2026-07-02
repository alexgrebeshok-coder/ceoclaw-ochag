import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/milestones (топ-level список) — Волна 1, аудит C2 (IDOR).
 *
 * До фикса: `prisma.project.findUnique({ where: { id: projectId } })` без фильтра
 * по воркспейсу + `findMany` без project.workspaceId-фильтра → любой
 * аутентифицированный пользователь передавал чужой UUID (или вообще без projectId)
 * и получал milestones чужой организации. После фикса: findFirst/findMany/count с
 * `project: { workspaceId: { in: <активные> } }`. Milestone — вложенный ресурс
 * (как в шаге 3 milestones/[id]).
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора; чужой project → 404 (milestones НЕ читаются); свой project →
 * 200 (composition root доходит до NextResponse.json); без projectId — findMany
 * возвращает только свои milestones (чужие отсеяны на уровне запроса); без ws —
 * пустой результат без запроса к БД. findFirst/findMany замоканы так, чтобы честно
 * применять workspaceId-фильтр — как БД.
 *
 * Списочный роут GET-only (write-точек нет) — отдельного IDOR-write здесь нет.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  projectFindFirst: vi.fn(),
  milestoneFindMany: vi.fn(),
  milestoneCount: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: {
      findFirst: mocks.projectFindFirst,
    },
    milestone: {
      findMany: mocks.milestoneFindMany,
      count: mocks.milestoneCount,
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/milestones/route";

type FindFirstArgs = {
  where: { id: string; workspaceId?: { in: string[] } };
};
type FindManyArgs = {
  where: {
    projectId?: string;
    project?: { workspaceId?: { in: string[] } };
  };
};

/** Имитация строк БД: project-1 ∈ executive, project-2 ∈ delivery. */
const PROJECTS: Record<string, { id: string; workspaceId: string }> = {
  "project-1": { id: "project-1", workspaceId: "executive" },
  "project-2": { id: "project-2", workspaceId: "delivery" },
};

const MILESTONES: Record<
  string,
  { id: string; projectId: string; workspaceId: string; title: string }
> = {
  "ms-1": { id: "ms-1", projectId: "project-1", workspaceId: "executive", title: "M1" },
  "ms-2": { id: "ms-2", projectId: "project-2", workspaceId: "delivery", title: "M2" },
};

function milestoneRecord(id: string) {
  const row = MILESTONES[id];
  return {
    id: row.id,
    title: row.title,
    description: null,
    date: new Date("2026-01-01"),
    status: "upcoming",
    projectId: row.projectId,
    createdAt: new Date(),
    updatedAt: new Date(),
    project: { id: row.projectId, name: `Project ${row.projectId}` },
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
      ? `http://localhost/api/milestones?projectId=${projectId}`
      : "http://localhost/api/milestones";
  return new NextRequest(new Request(url, { method: "GET" }));
}

describe("milestones (list) GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.projectFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = PROJECTS[args.where.id];
      if (!record) return null;
      const allowed = args.where.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? { id: record.id } : null;
    });
    mocks.milestoneFindMany.mockImplementation(async (args: FindManyArgs) => {
      const allowed = args.where?.project?.workspaceId?.in ?? [];
      const projectFilter = args.where?.projectId;
      return Object.values(MILESTONES)
        .filter((r) => allowed.includes(r.workspaceId))
        .filter((r) => (projectFilter ? r.projectId === projectFilter : true))
        .map((r) => milestoneRecord(r.id));
    });
    mocks.milestoneCount.mockImplementation(async (args: FindManyArgs) => {
      const allowed = args.where?.project?.workspaceId?.in ?? [];
      const projectFilter = args.where?.projectId;
      return Object.values(MILESTONES)
        .filter((r) => allowed.includes(r.workspaceId))
        .filter((r) => (projectFilter ? r.projectId === projectFilter : true)).length;
    });
  });

  it("чужой projectId → 404, where ограничен активным воркспейсом, milestones НЕ читаются", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("project-2"));

    expect(res.status).toBe(404);
    expect(mocks.projectFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "project-2",
          workspaceId: { in: ["executive"] },
        }),
      })
    );
    expect(mocks.milestoneFindMany).not.toHaveBeenCalled();
    expect(mocks.milestoneCount).not.toHaveBeenCalled();
  });

  it("свой projectId → 200, milestones возвращены (wiring end-to-end)", async () => {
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
    expect(mocks.milestoneFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          projectId: "project-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
    const body = await res.json();
    expect(body.milestones).toHaveLength(1);
    expect(body.milestones[0].id).toBe("ms-1");
    expect(body.pagination.total).toBe(1);
  });

  it("без projectId → 200, findMany возвращает только свои milestones (чужой отсеян)", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest(null));

    expect(res.status).toBe(200);
    expect(mocks.projectFindFirst).not.toHaveBeenCalled();
    expect(mocks.milestoneFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
    const body = await res.json();
    expect(body.milestones).toHaveLength(1);
    expect(body.milestones[0].id).toBe("ms-1");
    expect(body.milestones.some((m: { id: string }) => m.id === "ms-2")).toBe(false);
  });

  it("без воркспейса в профиле → 200 пустой без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("project-1"));

    expect(res.status).toBe(200);
    expect(mocks.projectFindFirst).not.toHaveBeenCalled();
    expect(mocks.milestoneFindMany).not.toHaveBeenCalled();
    expect(mocks.milestoneCount).not.toHaveBeenCalled();
    const body = await res.json();
    expect(body).toEqual({
      milestones: [],
      pagination: { page: 1, limit: 50, total: 0, hasMore: false },
    });
  });
});
