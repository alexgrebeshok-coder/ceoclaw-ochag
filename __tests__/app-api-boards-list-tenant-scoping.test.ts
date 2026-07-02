import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/boards (список) — Волна 1, аудит C2 (IDOR).
 *
 * Board — вложенный ресурс (projectId→project.workspaceId). До фикса findUnique
 * без workspace-фильтра + findMany без project.workspaceId → чужой projectId или
 * no-projectId отдавали доски всех tenant'ов.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  projectFindFirst: vi.fn(),
  boardFindMany: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: { findFirst: mocks.projectFindFirst },
    board: { findMany: mocks.boardFindMany },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/boards/route";

type FindFirstArgs = { where: { id: string; workspaceId?: { in: string[] } } };
type FindManyArgs = {
  where: { projectId?: string; project?: { workspaceId?: { in: string[] } } };
};

const PROJECTS: Record<string, { id: string; workspaceId: string }> = {
  "project-1": { id: "project-1", workspaceId: "executive" },
  "project-2": { id: "project-2", workspaceId: "delivery" },
};

const BOARDS: Record<string, { id: string; projectId: string; workspaceId: string }> = {
  "board-1": { id: "board-1", projectId: "project-1", workspaceId: "executive" },
  "board-2": { id: "board-2", projectId: "project-2", workspaceId: "delivery" },
};

function boardRecord(id: string) {
  const row = BOARDS[id];
  return {
    id: row.id,
    name: "Board",
    projectId: row.projectId,
    createdAt: new Date(),
    updatedAt: new Date(),
    project: { id: row.projectId, name: "P", status: "active", progress: 0 },
    columns: [],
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
      ? `http://localhost/api/boards?projectId=${projectId}`
      : "http://localhost/api/boards";
  return new NextRequest(new Request(url, { method: "GET" }));
}

describe("boards (list) GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.projectFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = PROJECTS[args.where.id];
      if (!record) return null;
      const allowed = args.where.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? { id: record.id } : null;
    });
    mocks.boardFindMany.mockImplementation(async (args: FindManyArgs) => {
      const allowed = args.where?.project?.workspaceId?.in ?? [];
      const projectFilter = args.where?.projectId;
      return Object.values(BOARDS)
        .filter((r) => allowed.includes(r.workspaceId))
        .filter((r) => (projectFilter ? r.projectId === projectFilter : true))
        .map((r) => boardRecord(r.id));
    });
  });

  it("чужой projectId → 404, boards НЕ читаются", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const res = await GET(getRequest("project-2"));
    expect(res.status).toBe(404);
    expect(mocks.boardFindMany).not.toHaveBeenCalled();
  });

  it("свой projectId → 200 + wiring", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const res = await GET(getRequest("project-1"));
    expect(res.status).toBe(200);
    expect(mocks.boardFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          projectId: "project-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0].id).toBe("board-1");
  });

  it("без projectId → только свои boards", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const res = await GET(getRequest(null));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0].id).toBe("board-1");
  });

  it("без воркспейса → 200 пустой без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);
    const res = await GET(getRequest("project-1"));
    expect(res.status).toBe(200);
    expect(mocks.projectFindFirst).not.toHaveBeenCalled();
    expect(mocks.boardFindMany).not.toHaveBeenCalled();
    expect(await res.json()).toEqual([]);
  });
});
