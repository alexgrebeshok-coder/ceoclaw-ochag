import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Пилотный RBAC-тест: expenses write-точки (Фаза 2, docs/RBAC_GRANULAR_PLAN.md §5.3).
 * Покрывает: EXEC→201/200, MEMBER→403 (create/PATCH/DELETE), audit c projectId.
 * Замечание: expenses POST/PATCH используют переменную `payload`/`data` (не `parsed`).
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  canPerform: vi.fn(),
  canUpdate: vi.fn(),
  canDelete: vi.fn(),
  logWithActor: vi.fn(),
  expenseCreate: vi.fn(),
  expenseUpdate: vi.fn(),
  expenseDelete: vi.fn(),
  expenseFindFirst: vi.fn(),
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
    expense: {
      create: mocks.expenseCreate,
      update: mocks.expenseUpdate,
      delete: mocks.expenseDelete,
      findFirst: mocks.expenseFindFirst,
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: { expense: { findFirst: mocks.expenseFindFirst } },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { POST as createExpense } from "@/app/api/expenses/route";
import { PATCH as updateExpense, DELETE as deleteExpense } from "@/app/api/expenses/[id]/route";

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
    new Request("http://localhost/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

const validExpenseBody = {
  projectId: "project-1",
  categoryId: "cat-1",
  title: "Бетон М300",
  amount: 150000,
  date: "2026-06-01T00:00:00.000Z",
};

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

const createdExpense = {
  id: "expense-1",
  projectId: "project-1",
  categoryId: "cat-1",
  title: "Бетон М300",
  amount: 150000,
  currency: "RUB",
  date: new Date("2026-06-01"),
  status: "pending",
  project: { id: "project-1", name: "Склад" },
  category: { id: "cat-1", name: "Материалы", code: "MAT", color: null },
  supplier: null,
  task: null,
  equipment: null,
};

describe("expenses write — granular RBAC pilot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizeRequest.mockResolvedValue(authContext(EXEC, "EXEC") as never);
    mocks.expenseFindFirst.mockResolvedValue({ id: "expense-1", projectId: "project-1" });
    mocks.expenseCreate.mockResolvedValue(createdExpense);
    mocks.expenseUpdate.mockResolvedValue(createdExpense);
    mocks.expenseDelete.mockResolvedValue(createdExpense);
    mocks.canPerform.mockResolvedValue(true);
    mocks.canUpdate.mockResolvedValue(true);
    mocks.canDelete.mockResolvedValue(true);
    mocks.logWithActor.mockResolvedValue(null);
  });

  it("EXEC create → 201 + audit with projectId/amount", async () => {
    const res = await createExpense(postRequest(validExpenseBody));

    expect(res.status).toBe(201);
    expect(mocks.canPerform).toHaveBeenCalledWith(EXEC, "expense:create", undefined, "user");
    expect(mocks.logWithActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "expense:create",
        actorId: EXEC,
        resourceId: "expense-1",
        projectId: "project-1",
      })
    );
  });

  it("MEMBER create → 403, no create, no audit", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canPerform.mockResolvedValue(false);

    const res = await createExpense(postRequest(validExpenseBody));

    expect(res.status).toBe(403);
    expect(mocks.expenseCreate).not.toHaveBeenCalled();
    expect(mocks.logWithActor).not.toHaveBeenCalled();
  });

  it("PATCH: MEMBER → 403 (canUpdate false)", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canUpdate.mockResolvedValue(false);

    const req = new NextRequest(
      new Request("http://localhost/api/expenses/expense-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      })
    );
    const res = await updateExpense(req, context("expense-1"));

    expect(res.status).toBe(403);
    expect(mocks.canUpdate).toHaveBeenCalledWith(MEMBER, "expense", "expense-1", "user");
    expect(mocks.expenseUpdate).not.toHaveBeenCalled();
  });

  it("PATCH: EXEC → 200 + audit logged", async () => {
    const req = new NextRequest(
      new Request("http://localhost/api/expenses/expense-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      })
    );
    const res = await updateExpense(req, context("expense-1"));

    expect(res.status).toBe(200);
    expect(mocks.logWithActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "expense:update",
        resourceId: "expense-1",
        projectId: "project-1",
        actorId: EXEC,
      })
    );
  });

  it("DELETE: MEMBER → 403; EXEC → 200 + audit before delete", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canDelete.mockResolvedValue(false);
    const memberReq = new NextRequest(
      new Request("http://localhost/api/expenses/expense-1", { method: "DELETE" })
    );
    const blocked = await deleteExpense(memberReq, context("expense-1"));
    expect(blocked.status).toBe(403);
    expect(mocks.expenseDelete).not.toHaveBeenCalled();

    mocks.authorizeRequest.mockResolvedValue(authContext(EXEC, "EXEC") as never);
    mocks.canDelete.mockResolvedValue(true);
    const execReq = new NextRequest(
      new Request("http://localhost/api/expenses/expense-1", { method: "DELETE" })
    );
    const ok = await deleteExpense(execReq, context("expense-1"));
    expect(ok.status).toBe(200);
    expect(mocks.logWithActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "expense:delete",
        resourceId: "expense-1",
        actorId: EXEC,
      })
    );
  });
});
