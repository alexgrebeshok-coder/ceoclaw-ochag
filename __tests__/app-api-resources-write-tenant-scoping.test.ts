import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  canUpdate: vi.fn(),
  canDelete: vi.fn(),
  logWithActor: vi.fn(),
  equipmentFindFirst: vi.fn(),
  equipmentUpdate: vi.fn(),
  equipmentDelete: vi.fn(),
  expenseFindFirst: vi.fn(),
  expenseUpdate: vi.fn(),
  expenseDelete: vi.fn(),
  contractFindFirst: vi.fn(),
  contractUpdate: vi.fn(),
  documentFindFirst: vi.fn(),
  documentUpdate: vi.fn(),
  documentDelete: vi.fn(),
  teamMemberFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/permissions", () => ({
  PermissionManager: { canUpdate: mocks.canUpdate, canDelete: mocks.canDelete },
}));
vi.mock("@/lib/audit", () => ({ AuditLogger: { logWithActor: mocks.logWithActor } }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    equipment: { update: mocks.equipmentUpdate, delete: mocks.equipmentDelete },
    expense: { update: mocks.expenseUpdate, delete: mocks.expenseDelete },
    contract: { update: mocks.contractUpdate },
    document: { update: mocks.documentUpdate, delete: mocks.documentDelete },
    teamMember: { findFirst: mocks.teamMemberFindFirst },
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    equipment: { findFirst: mocks.equipmentFindFirst },
    expense: { findFirst: mocks.expenseFindFirst },
    contract: { findFirst: mocks.contractFindFirst },
    document: { findFirst: mocks.documentFindFirst },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { PATCH as patchEquipment, DELETE as deleteEquipment } from "@/app/api/equipment/[id]/route";
import { PATCH as patchExpense, DELETE as deleteExpense } from "@/app/api/expenses/[id]/route";
import { PATCH as patchContract } from "@/app/api/contracts/[id]/route";
import { PUT as putDocument, DELETE as deleteDocument } from "@/app/api/documents/[id]/route";

type Store = Record<string, { id: string; workspaceId: string | null }>;

function makeStore(items: Store) {
  return (findFirst: typeof mocks.equipmentFindFirst, id: string) => {
    findFirst.mockImplementation(async (args: {
      where: { id: string; project?: { workspaceId?: { in: string[] } } };
    }) => {
      const record = items[args.where.id];
      if (!record || !record.workspaceId) return null;
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(record.workspaceId) ? { id: record.id, projectId: "p1" } : null;
    });
  };
}

function auth(workspaceId: string) {
  return {
    accessProfile: { userId: "u1", name: "T", role: "PM", workspaceId, organizationSlug: "demo" },
    workspace: { id: workspaceId },
  };
}

function ctx(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("write tenant scoping — equipment/expense/contract/document", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizeRequest.mockResolvedValue(auth("executive") as never);
    mocks.canUpdate.mockResolvedValue(true);
    mocks.canDelete.mockResolvedValue(true);
    mocks.logWithActor.mockResolvedValue(null);
    mocks.equipmentUpdate.mockResolvedValue({ id: "equipment-1" });
    mocks.equipmentDelete.mockResolvedValue({});
    mocks.expenseUpdate.mockResolvedValue({ id: "expense-1", projectId: "p1", amount: 1, status: "draft" });
    mocks.expenseDelete.mockResolvedValue({});
    mocks.contractUpdate.mockResolvedValue({ id: "contract-1" });
    mocks.documentUpdate.mockResolvedValue({
      id: "doc-1",
      projectId: "p1",
      project: { id: "p1", name: "P" },
      owner: null,
    });
    mocks.documentDelete.mockResolvedValue({});
    mocks.teamMemberFindFirst.mockResolvedValue(null);
  });

  it("equipment PATCH: чужой → 404", async () => {
    makeStore({
      "equipment-1": { id: "equipment-1", workspaceId: "executive" },
      "equipment-2": { id: "equipment-2", workspaceId: "delivery" },
    })(mocks.equipmentFindFirst, "equipment-2");
    const req = new NextRequest(
      new Request("http://localhost/api/equipment/equipment-2", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "available" }),
      })
    );
    expect((await patchEquipment(req, ctx("equipment-2"))).status).toBe(404);
    expect(mocks.equipmentUpdate).not.toHaveBeenCalled();
  });

  it("expense DELETE: чужой → 404", async () => {
    makeStore({
      "expense-1": { id: "expense-1", workspaceId: "executive" },
      "expense-2": { id: "expense-2", workspaceId: "delivery" },
    })(mocks.expenseFindFirst, "expense-2");
    const req = new NextRequest(
      new Request("http://localhost/api/expenses/expense-2", { method: "DELETE" })
    );
    expect((await deleteExpense(req, ctx("expense-2"))).status).toBe(404);
    expect(mocks.expenseDelete).not.toHaveBeenCalled();
  });

  it("contract PATCH: свой → 200", async () => {
    makeStore({ "contract-1": { id: "contract-1", workspaceId: "executive" } })(
      mocks.contractFindFirst,
      "contract-1"
    );
    const req = new NextRequest(
      new Request("http://localhost/api/contracts/contract-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "ok" }),
      })
    );
    expect((await patchContract(req, ctx("contract-1"))).status).toBe(200);
    expect(mocks.contractUpdate).toHaveBeenCalled();
  });

  it("document PUT: чужой → 404", async () => {
    makeStore({
      "doc-1": { id: "doc-1", workspaceId: "executive" },
      "doc-2": { id: "doc-2", workspaceId: "delivery" },
    })(mocks.documentFindFirst, "doc-2");
    mocks.documentFindFirst.mockImplementation(async (args: {
      where: { id: string; project?: { workspaceId?: { in: string[] } } };
    }) => {
      const ws = args.where.id === "doc-2" ? "delivery" : "executive";
      const allowed = args.where.project?.workspaceId?.in ?? [];
      return allowed.includes(ws) ? { id: args.where.id, projectId: "p1", project: { id: "p1" } } : null;
    });
    const req = new NextRequest(
      new Request("http://localhost/api/documents/doc-2", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "x" }),
      })
    );
    expect((await putDocument(req, ctx("doc-2"))).status).toBe(404);
    expect(mocks.documentUpdate).not.toHaveBeenCalled();
  });

  it("document DELETE: свой → 200", async () => {
    mocks.documentFindFirst.mockResolvedValue({
      id: "doc-1",
      projectId: "p1",
      project: { id: "p1" },
    });
    const req = new NextRequest(
      new Request("http://localhost/api/documents/doc-1", { method: "DELETE" })
    );
    expect((await deleteDocument(req, ctx("doc-1"))).status).toBe(200);
    expect(mocks.documentDelete).toHaveBeenCalled();
  });
});
