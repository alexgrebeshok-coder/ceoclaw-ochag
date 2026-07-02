import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Tenant-scoping GET /api/approvals/[id] — Волна 1, аудит C2 (массовый IDOR).
 *
 * Approval — глобальная сущность без workspaceId: tenant-привязка через
 * entityType + entityId (project/task/risk/work_report/orchestration_workflow_run/
 * ai_run). Без доказуемой связи с воркспейсом → 404 (как nullable projectId у
 * Equipment). Неизвестный entityType → deny.
 *
 * Write-точка PATCH (findUnique existing без tenant-check) — отдельный IDOR-write.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  approvalFindUnique: vi.fn(),
  projectFindFirst: vi.fn(),
  taskFindFirst: vi.fn(),
  workflowRunFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/db", () => ({
  prisma: {
    approval: { findUnique: mocks.approvalFindUnique },
    project: { findFirst: mocks.projectFindFirst },
    task: { findFirst: mocks.taskFindFirst },
    risk: { findFirst: vi.fn() },
    workReport: { findFirst: vi.fn() },
    workflowRun: { findFirst: mocks.workflowRunFindFirst },
    aiRunLedger: { findFirst: vi.fn() },
    agent: { findFirst: vi.fn() },
  },
}));

import { GET } from "@/app/api/approvals/[id]/route";

const APPROVALS: Record<
  string,
  {
    id: string;
    entityType: string;
    entityId: string | null;
    workspaceId: string;
    metadata?: string | null;
  }
> = {
  "apr-1": {
    id: "apr-1",
    entityType: "task",
    entityId: "task-1",
    workspaceId: "executive",
  },
  "apr-2": {
    id: "apr-2",
    entityType: "task",
    entityId: "task-2",
    workspaceId: "delivery",
  },
  "apr-3": {
    id: "apr-3",
    entityType: "unknown_type",
    entityId: "x-1",
    workspaceId: "executive",
  },
  "apr-4": {
    id: "apr-4",
    entityType: "task",
    entityId: null,
    workspaceId: "executive",
  },
};

function approvalRecord(id: string) {
  const row = APPROVALS[id];
  return {
    id: row.id,
    type: "task_creation",
    entityType: row.entityType,
    entityId: row.entityId,
    title: "Test approval",
    description: null,
    status: "pending",
    requestedById: "user-1",
    reviewedById: null,
    comment: null,
    metadata: row.metadata ?? null,
    createdAt: new Date(),
    reviewedAt: null,
    expiresAt: null,
    requestedBy: { id: "user-1", name: "Test", email: "t@test.com", image: null },
    reviewedBy: null,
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
    new Request(`http://localhost/api/approvals/${id}`, { method: "GET" })
  );
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("approvals GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.approvalFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) => {
      const row = APPROVALS[where.id];
      return row ? approvalRecord(where.id) : null;
    });

    mocks.taskFindFirst.mockImplementation(
      async (args: { where: { id: string; project?: { workspaceId?: { in: string[] } } } }) => {
        const approval = Object.values(APPROVALS).find(
          (a) => a.entityType === "task" && a.entityId === args.where.id
        );
        if (!approval) return null;
        const allowed = args.where.project?.workspaceId?.in ?? [];
        return allowed.includes(approval.workspaceId) ? { id: args.where.id } : null;
      }
    );

    mocks.projectFindFirst.mockResolvedValue(null);
    mocks.workflowRunFindFirst.mockResolvedValue(null);
  });

  it("чужой workspace → 404, entity lookup ограничен активным воркспейсом", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const res = await GET(getRequest("apr-2"), context("apr-2"));

    expect(res.status).toBe(404);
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

    const res = await GET(getRequest("apr-1"), context("apr-1"));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.approval.id).toBe("apr-1");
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

    const res = await GET(getRequest("apr-1"), context("apr-1"));

    expect(res.status).toBe(404);
    expect(mocks.approvalFindUnique).not.toHaveBeenCalled();
  });

  it("неизвестный entityType или null entityId → 404", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    const resUnknown = await GET(getRequest("apr-3"), context("apr-3"));
    expect(resUnknown.status).toBe(404);

    const resNoEntity = await GET(getRequest("apr-4"), context("apr-4"));
    expect(resNoEntity.status).toBe(404);
  });
});
