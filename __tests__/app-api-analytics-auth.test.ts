import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  loadExecutiveSnapshot: vi.fn(),
  buildPortfolioPlanFactSummary: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/briefs/snapshot", () => ({ loadExecutiveSnapshot: mocks.loadExecutiveSnapshot }));
vi.mock("@/lib/plan-fact/service", () => ({
  buildPortfolioPlanFactSummary: mocks.buildPortfolioPlanFactSummary,
  buildProjectPlanFactSummary: vi.fn(),
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET as getPlanFact } from "@/app/api/analytics/plan-fact/route";

describe("analytics plan-fact — authorizeRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadExecutiveSnapshot.mockResolvedValue({ generatedAt: new Date(), projects: [] });
    mocks.buildPortfolioPlanFactSummary.mockReturnValue({ summary: true });
  });

  it("без сессии → 401, snapshot не грузится", async () => {
    mocks.authorizeRequest.mockResolvedValue(
      NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 }) as never
    );
    const res = await getPlanFact(new NextRequest("http://localhost/api/analytics/plan-fact"));
    expect(res.status).toBe(401);
    expect(mocks.loadExecutiveSnapshot).not.toHaveBeenCalled();
  });

  it("с сессией → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue({
      accessProfile: { userId: "u1", workspaceId: "executive", role: "PM" },
      workspace: { id: "executive" },
    } as never);
    const res = await getPlanFact(new NextRequest("http://localhost/api/analytics/plan-fact"));
    expect(res.status).toBe(200);
  });
});
