import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/projects/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `findUnique({ where: { id } })` без фильтра по воркспейсу → любой
 * аутентифицированный пользователь читал проект чужой организации по UUID.
 * После фикса: `findFirst({ where: { id, workspaceId: { in: <активные воркспейсы> } } })`.
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора, и чужой проект не возвращается (404). findFirst замокан
 * так, чтобы честно применять workspaceId-фильтр — как реальная БД.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  projectFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/permissions", () => ({
  PermissionManager: {
    canPerform: vi.fn().mockResolvedValue(true),
    canUpdate: vi.fn().mockResolvedValue(true),
    canDelete: vi.fn().mockResolvedValue(true),
    canCreate: vi.fn().mockResolvedValue(true),
    canRead: vi.fn().mockResolvedValue(true),
  },
}));
vi.mock("@/lib/audit", () => ({ AuditLogger: { logWithActor: vi.fn().mockResolvedValue(null) } }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: {
      findFirst: mocks.projectFindFirst,
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/projects/[id]/route";

type FindFirstArgs = {
  where: { id: string; workspaceId?: { in: string[] } };
};

/** Имитация строк БД: project-1 ∈ executive, project-2 ∈ delivery. */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "project-1": { id: "project-1", workspaceId: "executive" },
  "project-2": { id: "project-2", workspaceId: "delivery" },
};

function projectRecord(id: string) {
  return {
    id,
    name: "Test Project",
    description: null,
    status: "planning",
    direction: null,
    priority: "medium",
    start: new Date("2026-06-01"),
    end: new Date("2026-12-01"),
    budgetPlan: null,
    budgetFact: 0,
    progress: 0,
    health: "good",
    location: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    tasks: [],
    team: [],
    risks: [],
    milestones: [],
    documents: [],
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

function getRequest(id: string) {
  return new NextRequest(
    new Request(`http://localhost/api/projects/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("projects GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр, как БД: чужой воркспейс → null.
    mocks.projectFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? projectRecord(record.id) : null;
    });
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом актора", async () => {
    // Актор в executive запрашивает project-2, принадлежащий delivery.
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
  });

  it("свой workspace → 200", async () => {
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
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("project-1"), context("project-1"));

    expect(res.status).toBe(404);
    expect(mocks.projectFindFirst).not.toHaveBeenCalled();
  });
});
