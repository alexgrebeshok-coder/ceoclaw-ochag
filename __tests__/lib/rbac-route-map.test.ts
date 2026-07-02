import { describe, expect, it } from "vitest";

import {
  RBAC_WIRED_HANDLER_COUNT,
  RBAC_WIRED_WRITE_ROUTES,
} from "@/lib/server/rbac-route-map";

describe("rbac-route-map", () => {
  it("covers 12 write handlers across project/task/expense/risk", () => {
    expect(RBAC_WIRED_HANDLER_COUNT).toBe(12);
    expect(RBAC_WIRED_WRITE_ROUTES).toHaveLength(12);

    const resources = new Set(RBAC_WIRED_WRITE_ROUTES.map((entry) => entry.granular.split(":")[0]));
    expect([...resources].sort()).toEqual(["expense", "project", "risk", "task"]);
  });

  it("viewer role is not in allowedGranularRoles for any write route", () => {
    for (const entry of RBAC_WIRED_WRITE_ROUTES) {
      expect(entry.allowedGranularRoles).not.toContain("viewer");
    }
  });
});
