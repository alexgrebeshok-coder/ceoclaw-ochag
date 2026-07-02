import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/equipment/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `findUnique({ where: { id } })` без фильтра по воркспейсу → любой
 * аутентифицированный пользователь читал оборудование чужой организации по UUID.
 * После фикса: `findFirst({ where: { id, project: { workspaceId: { in: <активные> } } } })`.
 * Equipment — вложенный ресурс (как Expense/Contract/Task/Risk/Milestone/Document/
 * Board): tenant-фильтр через родительский project.
 *
 * Нюанс Equipment: projectId nullable (в отличие от Expense/Contract с обязательным
 * projectId). Оборудование без project не имеет tenant-связи → безопасный дефолт 404
 * (нет доказательства принадлежности актору, утечки нет). Покрыто отдельным кейсом.
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора через project.workspaceId, и чужое оборудование не возвращается
 * (404). findFirst замокан так, чтобы честно применять workspaceId-фильтр — как БД.
 *
 * Write-точки (PATCH `update where:{id}`, DELETE `delete where:{id}`) — отдельный
 * IDOR-write, вне этого шага: здесь покрыт только GET.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  equipmentFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    equipment: {
      findFirst: mocks.equipmentFindFirst,
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/equipment/[id]/route";

type FindFirstArgs = {
  where: { id: string; project?: { workspaceId?: { in: string[] } } };
};

/**
 * Имитация строк БД. workspaceId здесь — workspace родительского project
 * (Equipment.projectId → Project.workspaceId). null = нет project (unassigned).
 */
const STORE: Record<string, { id: string; workspaceId: string | null }> = {
  "equipment-1": { id: "equipment-1", workspaceId: "executive" },
  "equipment-2": { id: "equipment-2", workspaceId: "delivery" },
  "equipment-3": { id: "equipment-3", workspaceId: null },
};

function equipmentRecord(id: string) {
  const record = STORE[id];
  const hasProject = record.workspaceId !== null;
  return {
    id,
    name: "Excavator CAT-320",
    type: "heavy",
    model: "CAT-320",
    serialNumber: "SN-001",
    status: "available",
    projectId: hasProject ? "project-1" : null,
    hourlyRate: 1500,
    dailyRate: 12000,
    location: "Yamal",
    latitude: null,
    longitude: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    project: hasProject ? { id: "project-1", name: "Test Project" } : null,
    assignments: [],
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
    new Request(`http://localhost/api/equipment/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("equipment GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр через родительский project,
    // как БД: чужой воркспейс → null; нет project → null (нет tenant-связи).
    mocks.equipmentFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      if (!record.workspaceId) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? equipmentRecord(record.id) : null;
    });
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом актора", async () => {
    // Актор в executive запрашивает equipment-2, принадлежащий delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("equipment-2"), context("equipment-2"));

    expect(res.status).toBe(404);
    // Ключевое: where содержит workspaceId активного воркспейса (executive),
    // а НЕ delivery — чужие данные отфильтрованы на уровне запроса.
    expect(mocks.equipmentFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "equipment-2",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("equipment-1"), context("equipment-1"));

    expect(res.status).toBe(200);
    expect(mocks.equipmentFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "equipment-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("equipment-1"), context("equipment-1"));

    expect(res.status).toBe(404);
    expect(mocks.equipmentFindFirst).not.toHaveBeenCalled();
  });

  it("оборудование без project (nullable projectId) → 404, утечки нет", async () => {
    // equipment-3 не привязан к project → нет tenant-связи. Безопасный дефолт: 404
    // для любого актора (включая легитимного executive) — нет доказательства
    // принадлежности, поэтому не возвращаем. Where всё равно ограничен воркспейсом.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("equipment-3"), context("equipment-3"));

    expect(res.status).toBe(404);
    expect(mocks.equipmentFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "equipment-3",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });
});
