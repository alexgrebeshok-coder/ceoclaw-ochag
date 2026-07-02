import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/risks/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `findUnique({ where: { id } })` без фильтра по воркспейсу → любой
 * аутентифицированный пользователь читал риск чужой организации по UUID.
 * После фикса: `findFirst({ where: { id, workspaceId: { in: <активные воркспейсы> } } })`.
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора, и чужой риск не возвращается (404). findFirst замокан
 * так, чтобы честно применять workspaceId-фильтр — как реальная БД.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  riskFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    risk: {
      findFirst: mocks.riskFindFirst,
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/risks/[id]/route";

type FindFirstArgs = {
  where: { id: string; project?: { workspaceId?: { in: string[] } } };
};

/** Имитация строк БД: risk-1 ∈ executive, risk-2 ∈ delivery (через project). */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "risk-1": { id: "risk-1", workspaceId: "executive" },
  "risk-2": { id: "risk-2", workspaceId: "delivery" },
};

function riskRecord(id: string) {
  return {
    id,
    title: "Test Risk",
    description: null,
    probability: "medium",
    impact: "medium",
    severity: 3,
    status: "open",
    ownerId: null,
    projectId: "project-1",
    createdAt: new Date(),
    updatedAt: new Date(),
    project: { id: "project-1", name: "Test Project" },
    owner: null,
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
    new Request(`http://localhost/api/risks/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("risks GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр через родительский project,
    // как БД: чужой воркспейс → null.
    mocks.riskFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? riskRecord(record.id) : null;
    });
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом актора", async () => {
    // Актор в executive запрашивает risk-2, принадлежащий delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("risk-2"), context("risk-2"));

    expect(res.status).toBe(404);
    // Ключевое: where содержит workspaceId активного воркспейса (executive),
    // а НЕ delivery — чужие данные отфильтрованы на уровне запроса.
    expect(mocks.riskFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "risk-2",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("risk-1"), context("risk-1"));

    expect(res.status).toBe(200);
    expect(mocks.riskFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "risk-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("risk-1"), context("risk-1"));

    expect(res.status).toBe(404);
    expect(mocks.riskFindFirst).not.toHaveBeenCalled();
  });
});
