import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Пилотный RBAC-тест: tasks write-точки (Фаза 2, docs/RBAC_GRANULAR_PLAN.md §5.3).
 * Покрывает: EXEC→201, MEMBER→403 (create/update/delete), audit c projectId.
 * Особенность tasks/[id]: coarse permission = VIEW_TASKS (проходит даже read-only),
 * поэтому granular здесь даёт реальную защиту — основной кейс пилота.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  canPerform: vi.fn(),
  canUpdate: vi.fn(),
  canDelete: vi.fn(),
  logWithActor: vi.fn(),
  taskCreate: vi.fn(),
  taskUpdate: vi.fn(),
  taskDelete: vi.fn(),
  taskAggregate: vi.fn(),
  taskFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/permissions", () => ({
  PermissionManager: {
    canPerform: mocks.canPerform,
    canUpdate: mocks.canUpdate,
    canDelete: mocks.canDelete,
    canCreate: mocks.canPerform,
    canRead: mocks.canPerform,
  },
}));
vi.mock("@/lib/audit", () => ({ AuditLogger: { logWithActor: mocks.logWithActor } }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    task: {
      create: mocks.taskCreate,
      update: mocks.taskUpdate,
      delete: mocks.taskDelete,
      aggregate: mocks.taskAggregate,
      findFirst: mocks.taskFindFirst,
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    taskDependency: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    task: { findFirst: mocks.taskFindFirst },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { POST as createTask } from "@/app/api/tasks/route";
import { PUT as updateTask, PATCH as patchTask, DELETE as deleteTask } from "@/app/api/tasks/[id]/route";

const EXEC = "exec-user-1";
const MEMBER = "member-user-1";

function authContext(userId: string, role: string) {
  return {
    accessProfile: {
      organizationSlug: "ceoclaw-demo",
      userId,
      name: "Test",
      role,
      workspaceId: "executive",
    },
    workspace: { id: "executive" },
  };
}

function postRequest(body: unknown) {
  return new NextRequest(
    new Request("http://localhost/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

const validTaskBody = { title: "Test task", projectId: "project-1", dueDate: "2026-12-01" };

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

const createdTask = {
  id: "task-1",
  title: "Test task",
  description: null,
  projectId: "project-1",
  assigneeId: null,
  dueDate: new Date("2026-12-01"),
  status: "todo",
  percentComplete: 0,
  priority: "medium",
  order: 0,
  project: { id: "project-1", name: "Склад", direction: "construction" },
  assignee: null,
};

describe("tasks write — granular RBAC pilot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizeRequest.mockResolvedValue(authContext(EXEC, "EXEC") as never);
    mocks.taskAggregate.mockResolvedValue({ _max: { order: null } });
    mocks.taskFindFirst.mockResolvedValue({
      id: "task-1",
      projectId: "project-1",
      status: "todo",
      percentComplete: 0,
    });
    mocks.taskCreate.mockResolvedValue(createdTask);
    mocks.taskUpdate.mockResolvedValue(createdTask);
    mocks.taskDelete.mockResolvedValue(createdTask);
    mocks.canPerform.mockResolvedValue(true);
    mocks.canUpdate.mockResolvedValue(true);
    mocks.canDelete.mockResolvedValue(true);
    mocks.logWithActor.mockResolvedValue(null);
  });

  it("EXEC create → 201 + audit with projectId", async () => {
    const res = await createTask(postRequest(validTaskBody));

    expect(res.status).toBe(201);
    expect(mocks.canPerform).toHaveBeenCalledWith(EXEC, "task:create", undefined, "user");
    expect(mocks.logWithActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "task:create",
        actorId: EXEC,
        resourceId: "task-1",
        projectId: "project-1",
      })
    );
  });

  it("EXEC create with estimatedHours/actualCost → forwarded to prisma.task.create (regression: was silently dropped)", async () => {
    const res = await createTask(
      postRequest({ ...validTaskBody, estimatedHours: 8, actualCost: 3 })
    );

    expect(res.status).toBe(201);
    expect(mocks.taskCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ estimatedHours: 8, actualCost: 3 }),
      })
    );
  });

  it("MEMBER create → 403 (coarse MANAGE_TASKS passed, granular blocks)", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canPerform.mockResolvedValue(false);

    const res = await createTask(postRequest(validTaskBody));

    expect(res.status).toBe(403);
    expect(mocks.taskCreate).not.toHaveBeenCalled();
    expect(mocks.logWithActor).not.toHaveBeenCalled();
  });

  it("PUT: MEMBER (coarse VIEW_TASKS) → granular canUpdate blocks 403", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canUpdate.mockResolvedValue(false);

    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Renamed" }),
      })
    );
    const res = await updateTask(req, context("task-1"));

    expect(res.status).toBe(403);
    expect(mocks.canUpdate).toHaveBeenCalledWith(MEMBER, "task", "task-1");
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("PUT: EXEC → 200 + audit logged", async () => {
    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "in_progress" }),
      })
    );
    const res = await updateTask(req, context("task-1"));

    expect(res.status).toBe(200);
    expect(mocks.logWithActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "task:update",
        resourceId: "task-1",
        projectId: "project-1",
        actorId: EXEC,
      })
    );
  });

  it("PATCH: EXEC → 200 (regression: CeoclawApiAdapter.updateTask sends PATCH, route must not 405)", async () => {
    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "in_progress" }),
      })
    );
    const res = await patchTask(req, context("task-1"));

    expect(res.status).toBe(200);
    expect(mocks.taskUpdate).toHaveBeenCalled();
  });

  it("DELETE: MEMBER → 403; EXEC → 200 + audit before delete", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canDelete.mockResolvedValue(false);
    const memberReq = new NextRequest(
      new Request("http://localhost/api/tasks/task-1", { method: "DELETE" })
    );
    const blocked = await deleteTask(memberReq, context("task-1"));
    expect(blocked.status).toBe(403);
    expect(mocks.taskDelete).not.toHaveBeenCalled();

    mocks.authorizeRequest.mockResolvedValue(authContext(EXEC, "EXEC") as never);
    mocks.canDelete.mockResolvedValue(true);
    const execReq = new NextRequest(
      new Request("http://localhost/api/tasks/task-1", { method: "DELETE" })
    );
    const ok = await deleteTask(execReq, context("task-1"));
    expect(ok.status).toBe(200);
    expect(mocks.logWithActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "task:delete",
        resourceId: "task-1",
        actorId: EXEC,
      })
    );
  });
});
