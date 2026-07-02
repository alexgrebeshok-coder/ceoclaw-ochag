import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Write-IDOR tenant-scoping — tasks PUT/DELETE/move/reschedule/dependencies DELETE.
 * Чужой workspace → 404, мутация НЕ выполняется; свой → 200.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  canUpdate: vi.fn(),
  canDelete: vi.fn(),
  logWithActor: vi.fn(),
  taskFindFirst: vi.fn(),
  taskUpdate: vi.fn(),
  taskDelete: vi.fn(),
  taskAggregate: vi.fn(),
  columnFindFirst: vi.fn(),
  taskDependencyFindFirst: vi.fn(),
  taskDependencyDeleteMany: vi.fn(),
  getProjectSchedulingContext: vi.fn(),
  autoScheduleTasks: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/permissions", () => ({
  PermissionManager: {
    canUpdate: mocks.canUpdate,
    canDelete: mocks.canDelete,
  },
}));
vi.mock("@/lib/audit", () => ({ AuditLogger: { logWithActor: mocks.logWithActor } }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    task: {
      findFirst: mocks.taskFindFirst,
      update: mocks.taskUpdate,
      delete: mocks.taskDelete,
      aggregate: mocks.taskAggregate,
    },
    column: { findFirst: mocks.columnFindFirst },
    taskDependency: {
      findFirst: mocks.taskDependencyFindFirst,
      deleteMany: mocks.taskDependencyDeleteMany,
      findMany: vi.fn().mockResolvedValue([]),
    },
    $transaction: mocks.transaction,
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
vi.mock("@/lib/scheduling/service", () => ({
  getProjectSchedulingContext: mocks.getProjectSchedulingContext,
}));
vi.mock("@/lib/scheduling/auto-schedule", () => ({
  autoScheduleTasks: mocks.autoScheduleTasks,
}));

import { PUT as updateTask, DELETE as deleteTask } from "@/app/api/tasks/[id]/route";
import { PUT as moveTask } from "@/app/api/tasks/[id]/move/route";
import { POST as rescheduleTask } from "@/app/api/tasks/[id]/reschedule/route";
import { DELETE as deleteDependency } from "@/app/api/tasks/[id]/dependencies/[dependencyId]/route";

type TaskStore = Record<string, { id: string; workspaceId: string }>;
const TASK_STORE: TaskStore = {
  "task-1": { id: "task-1", workspaceId: "executive" },
  "task-2": { id: "task-2", workspaceId: "delivery" },
};

function authContext(workspaceId: string | undefined) {
  return {
    accessProfile: {
      organizationSlug: "ceoclaw-demo",
      userId: "user-1",
      name: "Test",
      role: "EXEC",
      workspaceId,
    },
    workspace: { id: workspaceId ?? "executive" },
  };
}

function taskSelectRecord(id: string) {
  return {
    id,
    projectId: "project-1",
    status: "todo",
    percentComplete: 0,
    columnId: "col-1",
    order: 0,
    title: "Task",
    startDate: new Date(),
    dueDate: new Date(),
    estimatedHours: 8,
    isMilestone: false,
    isManualSchedule: false,
    constraintType: null,
    constraintDate: null,
  };
}

function context(id: string, dependencyId?: string) {
  return dependencyId
    ? { params: Promise.resolve({ id, dependencyId }) }
    : { params: Promise.resolve({ id }) };
}

describe("tasks write — tenant scoping (Write-IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.canUpdate.mockResolvedValue(true);
    mocks.canDelete.mockResolvedValue(true);
    mocks.logWithActor.mockResolvedValue(null);
    mocks.taskAggregate.mockResolvedValue({ _max: { order: 0 } });
    mocks.taskUpdate.mockResolvedValue({
      ...taskSelectRecord("task-1"),
      project: { id: "project-1", name: "P", direction: null },
      assignee: null,
    });
    mocks.taskDelete.mockResolvedValue({});
    mocks.columnFindFirst.mockResolvedValue({
      id: "col-2",
      title: "In Progress",
      board: { projectId: "project-1" },
    });
    mocks.taskDependencyFindFirst.mockImplementation(async (args: {
      where: { id: string; taskId: string; task?: { project?: { workspaceId?: { in: string[] } } } };
    }) => {
      const task = TASK_STORE[args.where.taskId];
      if (!task) return null;
      const allowed = args.where.task?.project?.workspaceId?.in ?? [];
      if (!allowed.includes(task.workspaceId)) return null;
      if (args.where.id !== "dep-1") return null;
      return { id: "dep-1", taskId: args.where.taskId };
    });
    mocks.taskDependencyDeleteMany.mockResolvedValue({ count: 1 });
    mocks.getProjectSchedulingContext.mockResolvedValue({
      tasks: [],
      dependencies: [],
      project: { start: new Date(), end: new Date() },
    });
    mocks.autoScheduleTasks.mockReturnValue({ updatedTasks: [] });
    mocks.transaction.mockImplementation(async (ops: unknown[]) => {
      if (typeof ops === "function") return ops({});
      return Promise.all(ops);
    });

    mocks.taskFindFirst.mockImplementation(async (args: {
      where: { id: string; project?: { workspaceId?: { in: string[] } } };
    }) => {
      const record = TASK_STORE[args.where.id];
      if (!record) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? taskSelectRecord(record.id) : null;
    });
  });

  it("PUT: чужой workspace → 404, taskUpdate не вызывается", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-2", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Hacked" }),
      })
    );
    const res = await updateTask(req, context("task-2"));
    expect(res.status).toBe(404);
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("PUT: свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Updated" }),
      })
    );
    const res = await updateTask(req, context("task-1"));
    expect(res.status).toBe(200);
    expect(mocks.taskUpdate).toHaveBeenCalled();
  });

  it("DELETE: чужой workspace → 404, taskDelete не вызывается", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-2", { method: "DELETE" })
    );
    const res = await deleteTask(req, context("task-2"));
    expect(res.status).toBe(404);
    expect(mocks.taskDelete).not.toHaveBeenCalled();
  });

  it("DELETE: свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-1", { method: "DELETE" })
    );
    const res = await deleteTask(req, context("task-1"));
    expect(res.status).toBe(200);
    expect(mocks.taskDelete).toHaveBeenCalled();
  });

  it("move: чужой workspace → 404, taskUpdate не вызывается", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-2/move", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columnId: "col-2" }),
      })
    );
    const res = await moveTask(req, context("task-2"));
    expect(res.status).toBe(404);
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("reschedule: чужой workspace → 404", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-2/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newDueDate: "2026-12-01" }),
      })
    );
    const res = await rescheduleTask(req, context("task-2"));
    expect(res.status).toBe(404);
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("dependency DELETE: чужой workspace → 404, deleteMany не вызывается", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const req = new NextRequest(
      new Request("http://localhost/api/tasks/task-2/dependencies/dep-1", {
        method: "DELETE",
      })
    );
    const res = await deleteDependency(req, context("task-2", "dep-1"));
    expect(res.status).toBe(404);
    expect(mocks.taskDependencyDeleteMany).not.toHaveBeenCalled();
  });
});
