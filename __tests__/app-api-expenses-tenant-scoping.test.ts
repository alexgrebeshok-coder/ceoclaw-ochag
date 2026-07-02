import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/expenses/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `findUnique({ where: { id } })` без фильтра по воркспейсу → любой
 * аутентифицированный пользователь читал расход чужой организации по UUID.
 * После фикса: `findFirst({ where: { id, project: { workspaceId: { in: <активные> } } } })`.
 * Expense — вложенный ресурс (как Contract/Task/Risk/Milestone/Document):
 * tenant-фильтр через родительский project.
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора через project.workspaceId, и чужой расход не возвращается
 * (404). findFirst замокан так, чтобы честно применять workspaceId-фильтр — как БД.
 *
 * Write-точки (PATCH/DELETE `where:{id}`) — отдельный IDOR-write, вне этого шага:
 * здесь покрыт только GET.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  expenseFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    expense: {
      findFirst: mocks.expenseFindFirst,
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/expenses/[id]/route";

type FindFirstArgs = {
  where: { id: string; project?: { workspaceId?: { in: string[] } } };
};

/** Имитация строк БД: expense-1 ∈ executive, expense-2 ∈ delivery (через project). */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "expense-1": { id: "expense-1", workspaceId: "executive" },
  "expense-2": { id: "expense-2", workspaceId: "delivery" },
};

function expenseRecord(id: string) {
  return {
    id,
    projectId: "project-1",
    categoryId: "category-1",
    title: "Test Expense",
    description: null,
    amount: 5000,
    currency: "RUB",
    date: new Date(),
    status: "pending",
    documentUrl: null,
    supplierId: null,
    taskId: null,
    equipmentId: null,
    createdById: null,
    oneCRef: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    project: { id: "project-1", name: "Test Project" },
    category: { id: "category-1", name: "Materials", code: "materials", color: null },
    supplier: null,
    task: null,
    equipment: null,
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
    new Request(`http://localhost/api/expenses/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("expenses GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр через родительский project,
    // как БД: чужой воркспейс → null.
    mocks.expenseFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? expenseRecord(record.id) : null;
    });
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом актора", async () => {
    // Актор в executive запрашивает expense-2, принадлежащий delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("expense-2"), context("expense-2"));

    expect(res.status).toBe(404);
    // Ключевое: where содержит workspaceId активного воркспейса (executive),
    // а НЕ delivery — чужие данные отфильтрованы на уровне запроса.
    expect(mocks.expenseFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "expense-2",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("expense-1"), context("expense-1"));

    expect(res.status).toBe(200);
    expect(mocks.expenseFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "expense-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("expense-1"), context("expense-1"));

    expect(res.status).toBe(404);
    expect(mocks.expenseFindFirst).not.toHaveBeenCalled();
  });
});
