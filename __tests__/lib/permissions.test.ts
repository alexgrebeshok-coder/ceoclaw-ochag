import { describe, expect, it } from "vitest";

import { PermissionUtils } from "@/lib/permissions";

describe("PermissionUtils.matchesWildcard", () => {
  it("grants everything for a bare '*' permission", () => {
    expect(PermissionUtils.matchesWildcard("*", "project", "read")).toBe(true);
    expect(PermissionUtils.matchesWildcard("*", "task", "delete")).toBe(true);
  });

  it("grants any action on a resource for a 'resource:*' permission", () => {
    expect(PermissionUtils.matchesWildcard("task:*", "task", "create")).toBe(true);
    expect(PermissionUtils.matchesWildcard("task:*", "task", "delete")).toBe(true);
    expect(PermissionUtils.matchesWildcard("task:*", "project", "read")).toBe(false);
  });

  it("matches an exact resource:action permission", () => {
    expect(PermissionUtils.matchesWildcard("project:read", "project", "read")).toBe(true);
    expect(PermissionUtils.matchesWildcard("project:read", "project", "write")).toBe(false);
    expect(PermissionUtils.matchesWildcard("project:read", "task", "read")).toBe(false);
  });
});

describe("PermissionUtils.parsePermission", () => {
  it("parses a well-formed permission", () => {
    expect(PermissionUtils.parsePermission("project:read")).toEqual({
      resource: "project",
      action: "read",
    });
  });

  it("returns null for malformed permissions", () => {
    expect(PermissionUtils.parsePermission("project")).toBeNull();
    expect(PermissionUtils.parsePermission("a:b:c")).toBeNull();
  });
});

describe("PermissionUtils.formatPermission", () => {
  it("formats resource and action into resource:action", () => {
    expect(PermissionUtils.formatPermission("project", "read")).toBe("project:read");
  });
});
