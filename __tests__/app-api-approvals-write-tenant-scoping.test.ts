import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  approvalFindUnique: vi.fn(),
  projectFindFirst: vi.fn(),
  approvalUpdate: vi.fn(),
  ensureApprovalActorUser: vi.fn(),
  advanceWorkflowRun: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/db", () => ({
  prisma: {
    approval: { findUnique: mocks.approvalFindUnique, update: mocks.approvalUpdate },
    project: { findFirst: mocks.projectFindFirst },
    task: { findFirst: vi.fn() },
    risk: { findFirst: vi.fn() },
    workReport: { findFirst: vi.fn() },
    workflowRun: { findFirst: vi.fn() },
    aiRunLedger: { findFirst: vi.fn() },
    agent: { findFirst: vi.fn() },
  },
}));
vi.mock("@/lib/approvals/work-report-approval", () => ({
  WORK_REPORT_APPROVAL_ENTITY_TYPE: "work_report",
  ensureApprovalActorUser: mocks.ensureApprovalActorUser,
}));
vi.mock("@/lib/orchestration/workflow-service", () => ({
  advanceWorkflowRun: mocks.advanceWorkflowRun,
}));

import { PATCH as patchApproval } from "@/app/api/approvals/[id]/route";

function auth(workspaceId: string) {
  return {
    accessProfile: { userId: "u1", name: "T", role: "EXEC", workspaceId, organizationSlug: "demo" },
    workspace: { id: workspaceId },
  };
}

describe("approvals PATCH — write tenant scoping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizeRequest.mockResolvedValue(auth("executive") as never);
    mocks.ensureApprovalActorUser.mockResolvedValue("u1");
    mocks.approvalUpdate.mockResolvedValue({
      id: "apr-1",
      entityType: "project",
      entityId: "proj-1",
      status: "approved",
      metadata: null,
      requestedBy: null,
      reviewedBy: null,
    });
  });

  it("чужой workspace → 404, approval.update не вызывается", async () => {
    mocks.approvalFindUnique.mockResolvedValue({
      id: "apr-2",
      entityType: "project",
      entityId: "proj-delivery",
      status: "pending",
      metadata: null,
    });
    mocks.projectFindFirst.mockResolvedValue(null);

    const req = new NextRequest(
      new Request("http://localhost/api/approvals/apr-2", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      })
    );
    const res = await patchApproval(req, { params: Promise.resolve({ id: "apr-2" }) });
    expect(res.status).toBe(404);
    expect(mocks.approvalUpdate).not.toHaveBeenCalled();
  });

  it("свой workspace → 200", async () => {
    mocks.approvalFindUnique.mockResolvedValue({
      id: "apr-1",
      entityType: "project",
      entityId: "proj-1",
      status: "pending",
      metadata: null,
    });
    mocks.projectFindFirst.mockResolvedValue({ id: "proj-1" });

    const req = new NextRequest(
      new Request("http://localhost/api/approvals/apr-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      })
    );
    const res = await patchApproval(req, { params: Promise.resolve({ id: "apr-1" }) });
    expect(res.status).toBe(200);
    expect(mocks.approvalUpdate).toHaveBeenCalled();
  });
});
