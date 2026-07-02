import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/projects/[id]/labor-cost — Волна 1, аудит C2 (IDOR).
 *
 * До фикса: роут звал `calculateProjectLaborCost(id)`, внутри которого
 * `prisma.project.findUnique({ where: { id } })` без фильтра по воркспейсу →
 * любой аутентифицированный пользователь получал трудозатраты/ставки участников
 * чужой организации по UUID (resourceAssignment.findMany по task.projectId).
 * После фикса: `findFirst({ where: { id, workspaceId: { in: <активные> } } })`
 * в самом роуте, и только провалидированный id уходит в calculateProjectLaborCost.
 * Project — корневой tenant-ресурс (прямой workspaceId), как в шаге 1 (projects/[id])
 * и шаге 10 (projects/[id]/gantt).
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора, чужой project → 404 (calculateProjectLaborCost НЕ зовётся),
 * свой → 200 (cost возвращён; composition root доходит до NextResponse.json).
 * findFirst замокан так, чтобы честно применять workspaceId-фильтр — как БД.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  projectFindFirst: vi.fn(),
  calculateProjectLaborCost: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: {
      findFirst: mocks.projectFindFirst,
    },
  },
}));
vi.mock("@/lib/finance/assignment-costing", () => ({
  calculateProjectLaborCost: mocks.calculateProjectLaborCost,
}));

import { GET } from "@/app/api/projects/[id]/labor-cost/route";

type FindFirstArgs = {
  where: { id: string; workspaceId?: { in: string[] } };
};

/** Имитация строк БД: project-1 ∈ executive, project-2 ∈ delivery. */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "project-1": { id: "project-1", workspaceId: "executive" },
  "project-2": { id: "project-2", workspaceId: "delivery" },
};

const LABOR_COST = {
  projectId: "project-1",
  projectName: "Demo Project",
  assignments: [],
  totalHours: 0,
  totalCost: 0,
  currency: "RUB",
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
    new Request(`http://localhost/api/projects/${id}/labor-cost`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("projects/[id]/labor-cost GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр, как БД: чужой воркспейс → null.
    mocks.projectFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? { id: record.id } : null;
    });
    mocks.calculateProjectLaborCost.mockResolvedValue(LABOR_COST);
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом, cost НЕ считается", async () => {
    // Актор в executive запрашивает labor-cost для project-2 ∈ delivery.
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
    // composition root не доходит до расчёта — чужой project отсеян.
    expect(mocks.calculateProjectLaborCost).not.toHaveBeenCalled();
  });

  it("свой workspace → 200, cost возвращён (wiring end-to-end)", async () => {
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
    // composition root доходит до расчёта с провалидированным id.
    expect(mocks.calculateProjectLaborCost).toHaveBeenCalledWith("project-1");
    const body = await res.json();
    expect(body).toEqual(LABOR_COST);
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("project-1"), context("project-1"));

    expect(res.status).toBe(404);
    expect(mocks.projectFindFirst).not.toHaveBeenCalled();
    expect(mocks.calculateProjectLaborCost).not.toHaveBeenCalled();
  });
});
