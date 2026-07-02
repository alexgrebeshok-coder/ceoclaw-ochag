import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  executeHeartbeatRun: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/orchestration/heartbeat-executor", () => ({
  executeHeartbeatRun: mocks.executeHeartbeatRun,
}));

import { POST } from "@/app/api/orchestration/heartbeat/execute/route";

describe("heartbeat/execute — CRON_SECRET auth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.executeHeartbeatRun.mockResolvedValue({ ok: true });
  });

  it("без Bearer → 401, execute не вызывается", async () => {
    mocks.authorizeRequest.mockResolvedValue(
      NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 }) as never
    );
    const req = new NextRequest(
      new Request("http://localhost/api/orchestration/heartbeat/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId: "a1", workspaceId: "executive" }),
      })
    );
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.executeHeartbeatRun).not.toHaveBeenCalled();
  });

  it("с валидным ключом → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue({
      accessProfile: { userId: "system", role: "EXEC", workspaceId: "executive" },
      workspace: { id: "executive" },
    } as never);
    const req = new NextRequest(
      new Request("http://localhost/api/orchestration/heartbeat/execute", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-secret",
        },
        body: JSON.stringify({ agentId: "a1", workspaceId: "executive" }),
      })
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.executeHeartbeatRun).toHaveBeenCalled();
    expect(mocks.authorizeRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ requireApiKey: true })
    );
  });
});
