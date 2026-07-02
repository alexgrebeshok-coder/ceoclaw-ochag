import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/contracts/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `findUnique({ where: { id } })` без фильтра по воркспейсу → любой
 * аутентифицированный пользователь читал контракт чужой организации по UUID.
 * После фикса: `findFirst({ where: { id, project: { workspaceId: { in: <активные> } } } })`.
 * Contract — вложенный ресурс (как Task/Risk/Milestone/Document): tenant-фильтр
 * через родительский project.
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора через project.workspaceId, и чужой контракт не возвращается
 * (404). findFirst замокан так, чтобы честно применять workspaceId-фильтр — как БД.
 *
 * Write-точки (PATCH update where:{id}) — отдельный IDOR-write, вне этого шага:
 * здесь покрыт только GET.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  contractFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    contract: {
      findFirst: mocks.contractFindFirst,
      update: vi.fn(),
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/contracts/[id]/route";

type FindFirstArgs = {
  where: { id: string; project?: { workspaceId?: { in: string[] } } };
};

/** Имитация строк БД: contract-1 ∈ executive, contract-2 ∈ delivery (через project). */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "contract-1": { id: "contract-1", workspaceId: "executive" },
  "contract-2": { id: "contract-2", workspaceId: "delivery" },
};

function contractRecord(id: string) {
  return {
    id,
    number: "C-001",
    title: "Test Contract",
    type: "supply",
    supplierId: "supplier-1",
    projectId: "project-1",
    amount: 100000,
    paidAmount: 0,
    currency: "RUB",
    startDate: new Date(),
    endDate: new Date(),
    status: "active",
    documentUrl: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    project: { id: "project-1", name: "Test Project" },
    supplier: { id: "supplier-1", name: "Test Supplier" },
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
    new Request(`http://localhost/api/contracts/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("contracts GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр через родительский project,
    // как БД: чужой воркспейс → null.
    mocks.contractFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? contractRecord(record.id) : null;
    });
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом актора", async () => {
    // Актор в executive запрашивает contract-2, принадлежащий delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("contract-2"), context("contract-2"));

    expect(res.status).toBe(404);
    // Ключевое: where содержит workspaceId активного воркспейса (executive),
    // а НЕ delivery — чужие данные отфильтрованы на уровне запроса.
    expect(mocks.contractFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "contract-2",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("contract-1"), context("contract-1"));

    expect(res.status).toBe(200);
    expect(mocks.contractFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "contract-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("contract-1"), context("contract-1"));

    expect(res.status).toBe(404);
    expect(mocks.contractFindFirst).not.toHaveBeenCalled();
  });
});
