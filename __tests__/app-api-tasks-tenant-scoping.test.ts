import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/tasks/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `findUnique({ where: { id } })` без фильтра по воркспейсу → любой
 * аутентифицированный пользователь читал задачу чужой организации по UUID.
 * После фикса: `findFirst({ where: { id, project: { workspaceId: { in: <активные> } } } })`.
 * Task — вложенный ресурс (как Risk/Milestone): tenant-фильтр через родительский project.
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора через project.workspaceId, и чужая задача не возвращается
 * (404). findFirst замокан так, чтобы честно применять workspaceId-фильтр — как БД.
 *
 * Доп. нюанс tasks/[id]: после findFirst роут зовёт prisma.taskDependency.findMany
 * (рёбра зависимостей проекта) и enrichTaskWithDependencyInsights (чистая функция).
 * enricher здесь работает на реальных данных (пустые зависимости/рёбра) — это
 * доказывает, что tenant-scoped задача доходит до composition root без падения.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  taskFindFirst: vi.fn(),
  taskDependencyFindMany: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    task: {
      findFirst: mocks.taskFindFirst,
      update: vi.fn(),
      delete: vi.fn(),
    },
    taskDependency: {
      findMany: mocks.taskDependencyFindMany,
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/tasks/[id]/route";

type FindFirstArgs = {
  where: { id: string; project?: { workspaceId?: { in: string[] } } };
};

/** Имитация строк БД: task-1 ∈ executive, task-2 ∈ delivery (через project). */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "task-1": { id: "task-1", workspaceId: "executive" },
  "task-2": { id: "task-2", workspaceId: "delivery" },
};

function taskRecord(id: string) {
  return {
    id,
    title: "Test Task",
    description: null,
    status: "todo",
    priority: "medium",
    order: 0,
    dueDate: new Date(),
    percentComplete: 0,
    projectId: "project-1",
    createdAt: new Date(),
    updatedAt: new Date(),
    project: { id: "project-1", name: "Test Project", direction: null },
    assignee: null,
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

function getRequest(id: string) {
  return new NextRequest(
    new Request(`http://localhost/api/tasks/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("tasks GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр через родительский project,
    // как БД: чужой воркспейс → null.
    mocks.taskFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? taskRecord(record.id) : null;
    });
    // Рёбер зависимостей нет — enricher отработает на пустых данных.
    mocks.taskDependencyFindMany.mockResolvedValue([]);
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом актора", async () => {
    // Актор в executive запрашивает task-2, принадлежащий delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("task-2"), context("task-2"));

    expect(res.status).toBe(404);
    // Ключевое: where содержит workspaceId активного воркспейса (executive),
    // а НЕ delivery — чужие данные отфильтрованы на уровне запроса.
    expect(mocks.taskFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "task-2",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("task-1"), context("task-1"));

    expect(res.status).toBe(200);
    expect(mocks.taskFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "task-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("task-1"), context("task-1"));

    expect(res.status).toBe(404);
    expect(mocks.taskFindFirst).not.toHaveBeenCalled();
    expect(mocks.taskDependencyFindMany).not.toHaveBeenCalled();
  });
});
