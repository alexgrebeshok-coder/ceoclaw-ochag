import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  canPerform: vi.fn(),
  canUpdate: vi.fn(),
  canDelete: vi.fn(),
  riskCreate: vi.fn(),
  riskUpdate: vi.fn(),
  riskDelete: vi.fn(),
  riskFindUnique: vi.fn(),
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
vi.mock("@/lib/prisma", () => ({
  prisma: {
    risk: {
      create: mocks.riskCreate,
      update: mocks.riskUpdate,
      delete: mocks.riskDelete,
      findUnique: mocks.riskFindUnique,
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { POST as createRisk } from "@/app/api/risks/route";
import { PUT as updateRisk, DELETE as deleteRisk } from "@/app/api/risks/[id]/route";

const PM_USER = "pm-user-1";
const VIEWER_USER = "viewer-user-1";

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

const createdRisk = {
  id: "risk-1",
  title: "Test risk",
  description: null,
  probability: "medium",
  impact: "medium",
  severity: 3,
  status: "open",
  ownerId: null,
  projectId: "project-1",
  createdAt: new Date(),
  updatedAt: new Date(),
  project: { id: "project-1", name: "Project" },
  owner: null,
};

describe("risks write — granular RBAC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizeRequest.mockResolvedValue(authContext(PM_USER, "PM") as never);
    mocks.canPerform.mockResolvedValue(true);
    mocks.canUpdate.mockResolvedValue(true);
    mocks.canDelete.mockResolvedValue(true);
    mocks.riskCreate.mockResolvedValue(createdRisk);
    mocks.riskUpdate.mockResolvedValue(createdRisk);
    mocks.riskFindUnique.mockResolvedValue({ probability: "medium", impact: "medium" });
  });

  it("POST: PM with grant → 201", async () => {
    const req = new NextRequest(
      new Request("http://localhost/api/risks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Test risk",
          projectId: "project-1",
        }),
      })
    );

    const res = await createRisk(req);
    expect(res.status).toBe(201);
    expect(mocks.canPerform).toHaveBeenCalledWith(PM_USER, "risk:create", undefined, "user");
  });

  it("POST: viewer granular denied → 403", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(VIEWER_USER, "MEMBER") as never);
    mocks.canPerform.mockResolvedValue(false);

    const req = new NextRequest(
      new Request("http://localhost/api/risks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Test risk",
          projectId: "project-1",
        }),
      })
    );

    const res = await createRisk(req);
    expect(res.status).toBe(403);
    expect(mocks.riskCreate).not.toHaveBeenCalled();
  });

  it("PUT: granular canUpdate blocks viewer", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(VIEWER_USER, "MEMBER") as never);
    mocks.canUpdate.mockResolvedValue(false);

    const req = new NextRequest(
      new Request("http://localhost/api/risks/risk-1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Renamed" }),
      })
    );

    const res = await updateRisk(req, { params: Promise.resolve({ id: "risk-1" }) });
    expect(res.status).toBe(403);
    expect(mocks.canUpdate).toHaveBeenCalledWith(VIEWER_USER, "risk", "risk-1");
    expect(mocks.riskUpdate).not.toHaveBeenCalled();
  });

  it("DELETE: foreman without risk:delete → 403", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("ops-user", "OPS") as never);
    mocks.canDelete.mockResolvedValue(false);

    const req = new NextRequest(
      new Request("http://localhost/api/risks/risk-1", { method: "DELETE" })
    );

    const res = await deleteRisk(req, { params: Promise.resolve({ id: "risk-1" }) });
    expect(res.status).toBe(403);
    expect(mocks.riskDelete).not.toHaveBeenCalled();
  });
});
