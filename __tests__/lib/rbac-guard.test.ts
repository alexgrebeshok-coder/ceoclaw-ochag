import { describe, expect, it, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  canPerform: vi.fn(),
  canUpdate: vi.fn(),
  canDelete: vi.fn(),
  canRead: vi.fn(),
}));

vi.mock("@/lib/permissions", () => ({
  PermissionManager: {
    canPerform: mocks.canPerform,
    canUpdate: mocks.canUpdate,
    canDelete: mocks.canDelete,
    canRead: mocks.canRead,
  },
}));

import { requireGranularPermission } from "@/lib/server/rbac-guard";

const auth = {
  accessProfile: {
    organizationSlug: "ceoclaw-demo",
    userId: "user-1",
    name: "Test",
    role: "PM",
    workspaceId: "executive",
  },
  workspace: { id: "executive" },
};

describe("requireGranularPermission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("create → calls canPerform and returns null when allowed", async () => {
    mocks.canPerform.mockResolvedValue(true);

    const result = await requireGranularPermission(auth, {
      resource: "project",
      action: "create",
    });

    expect(result).toBeNull();
    expect(mocks.canPerform).toHaveBeenCalledWith("user-1", "project:create", undefined, "user");
  });

  it("create → 403 when denied", async () => {
    mocks.canPerform.mockResolvedValue(false);

    const result = await requireGranularPermission(auth, {
      resource: "task",
      action: "create",
    });

    expect(result?.status).toBe(403);
  });

  it("update → requires resourceId", async () => {
    const result = await requireGranularPermission(auth, {
      resource: "task",
      action: "update",
    });

    expect(result?.status).toBe(500);
    expect(mocks.canUpdate).not.toHaveBeenCalled();
  });

  it("update → canUpdate when allowed", async () => {
    mocks.canUpdate.mockResolvedValue(true);

    const result = await requireGranularPermission(auth, {
      resource: "expense",
      action: "update",
      resourceId: "exp-1",
    });

    expect(result).toBeNull();
    expect(mocks.canUpdate).toHaveBeenCalledWith("user-1", "expense", "exp-1");
  });

  it("delete → 403 when denied", async () => {
    mocks.canDelete.mockResolvedValue(false);

    const result = await requireGranularPermission(auth, {
      resource: "risk",
      action: "delete",
      resourceId: "risk-1",
    });

    expect(result?.status).toBe(403);
    expect(mocks.canDelete).toHaveBeenCalledWith("user-1", "risk", "risk-1");
  });
});
