import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/documents/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * До фикса: `findUnique({ where: { id } })` без фильтра по воркспейсу → любой
 * аутентифицированный пользователь читал документ чужой организации по UUID.
 * После фикса: `findFirst({ where: { id, project: { workspaceId: { in: <активные> } } } })`.
 * Document — вложенный ресурс (как Task/Risk/Milestone): tenant-фильтр через
 * родительский project.
 *
 * Здесь проверяем end-to-end: where-условие ОБЯЗАТЕЛЬНО ограничено активным
 * воркспейсом актора через project.workspaceId, и чужой документ не возвращается
 * (404). findFirst замокан так, чтобы честно применять workspaceId-фильтр — как БД.
 *
 * Write-точки (PUT/DELETE findUnique existingDocument) — отдельный IDOR-write,
 * вне этого шага: здесь покрыт только GET.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  documentFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    document: {
      findFirst: mocks.documentFindFirst,
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/documents/[id]/route";

type FindFirstArgs = {
  where: { id: string; project?: { workspaceId?: { in: string[] } } };
};

/** Имитация строк БД: doc-1 ∈ executive, doc-2 ∈ delivery (через project). */
const STORE: Record<string, { id: string; workspaceId: string }> = {
  "doc-1": { id: "doc-1", workspaceId: "executive" },
  "doc-2": { id: "doc-2", workspaceId: "delivery" },
};

function documentRecord(id: string) {
  return {
    id,
    title: "Test Document",
    description: null,
    filename: "test.pdf",
    url: "https://example.com/test.pdf",
    type: "pdf",
    size: 1024,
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
    new Request(`http://localhost/api/documents/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("documents GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // findFirst честно применяет workspaceId-фильтр через родительский project,
    // как БД: чужой воркспейс → null.
    mocks.documentFindFirst.mockImplementation(async (args: FindFirstArgs) => {
      const record = STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? documentRecord(record.id) : null;
    });
  });

  it("чужой workspace → 404, where ограничен активным воркспейсом актора", async () => {
    // Актор в executive запрашивает doc-2, принадлежащий delivery.
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("doc-2"), context("doc-2"));

    expect(res.status).toBe(404);
    // Ключевое: where содержит workspaceId активного воркспейса (executive),
    // а НЕ delivery — чужие данные отфильтрованы на уровне запроса.
    expect(mocks.documentFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "doc-2",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("doc-1"), context("doc-1"));

    expect(res.status).toBe(200);
    expect(mocks.documentFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "doc-1",
          project: { workspaceId: { in: ["executive"] } },
        }),
      })
    );
  });

  it("без воркспейса в профиле → 404 без запроса к БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);

    const res = await GET(getRequest("doc-1"), context("doc-1"));

    expect(res.status).toBe(404);
    expect(mocks.documentFindFirst).not.toHaveBeenCalled();
  });
});
