import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Пилотный RBAC-тест: projects write-точки (Фаза 2, docs/RBAC_GRANULAR_PLAN.md §5.3).
 * Покрывает: EXEC→200 (admin bypass), MEMBER→403 (нет grant), audit.logWithActor вызван
 * с правильными action/actorId/resourceId. Coarse authorizeRequest замокан на success-ветку;
 * PermissionManager.canPerform управляемо — именно granular-слой тестируется.
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  canPerform: vi.fn(),
  canUpdate: vi.fn(),
  canDelete: vi.fn(),
  logWithActor: vi.fn(),
  projectCreate: vi.fn(),
  projectUpdate: vi.fn(),
  projectDelete: vi.fn(),
  enforceProjectLimit: vi.fn(),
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
    project: {
      create: mocks.projectCreate,
      update: mocks.projectUpdate,
      delete: mocks.projectDelete,
      count: vi.fn().mockResolvedValue(0),
    },
  },
}));
vi.mock("@/lib/billing", () => ({ enforceProjectLimit: mocks.enforceProjectLimit }));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { POST as createProject } from "@/app/api/projects/route";
import { PUT as updateProject, DELETE as deleteProject } from "@/app/api/projects/[id]/route";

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
    new Request("http://localhost/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

const validProjectBody = {
  name: "Test Project",
  direction: "construction",
  start: "2026-06-01",
  end: "2026-12-01",
};

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

const createdProject = {
  id: "project-1",
  name: "Test Project",
  description: null,
  status: "planning",
  direction: null,
  priority: "medium",
  start: new Date("2026-06-01"),
  end: new Date("2026-12-01"),
  budgetPlan: null,
  budgetFact: 0,
  progress: 0,
  health: "good",
  location: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  tasks: [],
  team: [],
  risks: [],
  milestones: [],
  documents: [],
};

describe("projects write — granular RBAC pilot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizeRequest.mockResolvedValue(authContext(EXEC, "EXEC") as never);
    mocks.enforceProjectLimit.mockResolvedValue(null);
    mocks.projectCreate.mockResolvedValue(createdProject);
    mocks.projectUpdate.mockResolvedValue(createdProject);
    mocks.projectDelete.mockResolvedValue(createdProject);
    mocks.canPerform.mockResolvedValue(true);
    mocks.canUpdate.mockResolvedValue(true);
    mocks.canDelete.mockResolvedValue(true);
    mocks.logWithActor.mockResolvedValue(null);
  });

  it("EXEC create → 201 + audit logged", async () => {
    mocks.canPerform.mockResolvedValue(true);
    const res = await createProject(postRequest(validProjectBody));

    expect(res.status).toBe(201);
    expect(mocks.canPerform).toHaveBeenCalledWith(EXEC, "project:create", undefined, "user");
    expect(mocks.logWithActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "project:create",
        actorId: EXEC,
        resourceId: "project-1",
        projectId: "project-1",
        actorType: "user",
        status: "success",
      })
    );
  });

  it("MEMBER without grant → 403, no create, no audit", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canPerform.mockResolvedValue(false);

    const res = await createProject(postRequest(validProjectBody));

    expect(res.status).toBe(403);
    expect(mocks.projectCreate).not.toHaveBeenCalled();
    expect(mocks.logWithActor).not.toHaveBeenCalled();
  });

  it("MEMBER with grant → 201", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canPerform.mockResolvedValue(true);

    const res = await createProject(postRequest(validProjectBody));

    expect(res.status).toBe(201);
    expect(mocks.canPerform).toHaveBeenCalledWith(MEMBER, "project:create", undefined, "user");
  });

  it("PUT: granular canUpdate blocks MEMBER (403)", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canUpdate.mockResolvedValue(false);

    const req = new NextRequest(
      new Request("http://localhost/api/projects/project-1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Renamed" }),
      })
    );
    const res = await updateProject(req, context("project-1"));

    expect(res.status).toBe(403);
    expect(mocks.canUpdate).toHaveBeenCalledWith(MEMBER, "project", "project-1", "user");
    expect(mocks.projectUpdate).not.toHaveBeenCalled();
  });

  it("PUT: EXEC → 200 + audit logged with resourceId", async () => {
    const req = new NextRequest(
      new Request("http://localhost/api/projects/project-1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Renamed" }),
      })
    );
    const res = await updateProject(req, context("project-1"));

    expect(res.status).toBe(200);
    expect(mocks.logWithActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "project:update",
        resourceId: "project-1",
        actorId: EXEC,
      })
    );
  });

  it("DELETE: MEMBER → 403 (canDelete false); EXEC → 200 + audit before delete", async () => {
    // MEMBER blocked
    mocks.authorizeRequest.mockResolvedValue(authContext(MEMBER, "MEMBER") as never);
    mocks.canDelete.mockResolvedValue(false);
    const memberReq = new NextRequest(
      new Request("http://localhost/api/projects/project-1", { method: "DELETE" })
    );
    const blocked = await deleteProject(memberReq, context("project-1"));
    expect(blocked.status).toBe(403);
    expect(mocks.projectDelete).not.toHaveBeenCalled();

    // EXEC allowed
    mocks.authorizeRequest.mockResolvedValue(authContext(EXEC, "EXEC") as never);
    mocks.canDelete.mockResolvedValue(true);
    const execReq = new NextRequest(
      new Request("http://localhost/api/projects/project-1", { method: "DELETE" })
    );
    const ok = await deleteProject(execReq, context("project-1"));
    expect(ok.status).toBe(200);
    expect(mocks.logWithActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "project:delete",
        resourceId: "project-1",
        actorId: EXEC,
      })
    );
  });
});
