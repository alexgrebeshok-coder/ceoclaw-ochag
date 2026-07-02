import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/boards/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `findUnique({ where: { id } })` без фильтра по воркспейсу → любой
 * аутентифицированный пользователь читал доску чужой организации по UUID.
 * После фикса: `findFirst({ where: { id, project: { workspaceId: { in: <активные> } } } })`.
 * Board — вложенный ресурс (как Task/Risk/Milestone/Document/Contract/Expense):
 * tenant-фильтр через родительский project.
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора через project.workspaceId, и чужая доска не возвращается
 * (404). findFirst замокан так, чтобы честно применять workspaceId-фильтр — как БД.
 *
 * Доп. нюанс boards/[id]: после findFirst роут зовёт prisma.taskDependency.findMany
 * (рёбра зависимостей проекта), enrichTasksWithDependencyInsights (чистая функция)
 * и mapBoardRecordToView (чистая функция). enricher/mapper здесь работают на
 * реальных данных (пустые зависимости/рёбра) — это доказывает, что tenant-scoped
 * доска доходит до composition root без падения.
 *
 * Write-точки (PATCH/DELETE) — отдельный IDOR-write, вне этого шага: здесь покрыт
 * только GET.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  boardFindFirst: vi.fn(),
  taskDependencyFindMany: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    board: {
      findFirst: mocks.boardFindFirst,
    },
    taskDependency: {
      findMany: mocks.taskDependencyFindMany,
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/boards/[id]/route";

type FindFirstArgs = {
  where: { id: string; project?: { workspaceId?: { in: string[] } } };
};

/** Имитация строк БД: board-1 ∈ executive, board-2 ∈ delivery (через project). */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "board-1": { id: "board-1", workspaceId: "executive" },
  "board-2": { id: "board-2", workspaceId: "delivery" },
};

function boardRecord(id: string) {
  return {
    id,
    name: "Test Board",
    projectId: "project-1",
    createdAt: new Date(),
    updatedAt: new Date(),
    project: { id: "project-1", name: "Test Project", status: "active", progress: 0 },
    columns: [
      {
        id: "column-1",
        title: "To Do",
        order: 0,
        color: null,
        boardId: id,
        createdAt: new Date(),
        updatedAt: new Date(),
        tasks: [
          {
            id: "task-1",
            title: "Test Task",
            description: null,
            status: "todo",
            priority: "medium",
            order: 0,
            dueDate: new Date(),
            completedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            projectId: "project-1",
            assigneeId: null,
            assignee: null,
            dependencies: [],
          },
        ],
      },
    ],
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
    new Request(`http://localhost/api/boards/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("boards GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр через родительский project,
    // как БД: чужой воркспейс → null.
    mocks.boardFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? boardRecord(record.id) : null;
    });
    // Рёбер зависимостей нет — enricher отработает на пустых данных.
    mocks.taskDependencyFindMany.mockResolvedValue([]);
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом актора", async () => {
    // Актор в executive запрашивает board-2, принадлежащий delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("board-2"), context("board-2"));

    expect(res.status).toBe(404);
    // Ключевое: where содержит workspaceId активного воркспейса (executive),
    // а НЕ delivery — чужие данные отфильтрованы на уровне запроса.
    expect(mocks.boardFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "board-2",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("board-1"), context("board-1"));

    expect(res.status).toBe(200);
    expect(mocks.boardFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "board-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("board-1"), context("board-1"));

    expect(res.status).toBe(404);
    expect(mocks.boardFindFirst).not.toHaveBeenCalled();
  });
});
