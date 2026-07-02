import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/milestones/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `findUnique({ where: { id } })` без фильтра по воркспейсу → любой
 * аутентифицированный пользователь читал milestone чужой организации по UUID.
 * После фикса: `findFirst({ where: { id, project: { workspaceId: { in: <активные> } } } })`.
 * Milestone — вложенный ресурс (как Risk): tenant-фильтр через родительский project.
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора через project.workspaceId, и чужой milestone не возвращается
 * (404). findFirst замокан так, чтобы честно применять workspaceId-фильтр — как БД.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  milestoneFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    milestone: {
      findFirst: mocks.milestoneFindFirst,
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/milestones/[id]/route";

type FindFirstArgs = {
  where: { id: string; project?: { workspaceId?: { in: string[] } } };
};

/** Имитация строк БД: milestone-1 ∈ executive, milestone-2 ∈ delivery (через project). */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "milestone-1": { id: "milestone-1", workspaceId: "executive" },
  "milestone-2": { id: "milestone-2", workspaceId: "delivery" },
};

function milestoneRecord(id: string) {
  return {
    id,
    title: "Test Milestone",
    description: null,
    date: new Date(),
    status: "upcoming",
    projectId: "project-1",
    createdAt: new Date(),
    updatedAt: new Date(),
    project: { id: "project-1", name: "Test Project" },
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
    new Request(`http://localhost/api/milestones/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("milestones GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр через родительский project,
    // как БД: чужой воркспейс → null.
    mocks.milestoneFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? milestoneRecord(record.id) : null;
    });
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом актора", async () => {
    // Актор в executive запрашивает milestone-2, принадлежащий delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("milestone-2"), context("milestone-2"));

    expect(res.status).toBe(404);
    // Ключевое: where содержит workspaceId активного воркспейса (executive),
    // а НЕ delivery — чужие данные отфильтрованы на уровне запроса.
    expect(mocks.milestoneFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "milestone-2",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("milestone-1"), context("milestone-1"));

    expect(res.status).toBe(200);
    expect(mocks.milestoneFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "milestone-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("milestone-1"), context("milestone-1"));

    expect(res.status).toBe(404);
    expect(mocks.milestoneFindFirst).not.toHaveBeenCalled();
  });
});
