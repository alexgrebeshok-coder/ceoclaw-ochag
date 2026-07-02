import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  agentFindFirst: vi.fn(),
  listSecrets: vi.fn(),
  setSecret: vi.fn(),
  deleteSecret: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/db", () => ({
  prisma: { agent: { findFirst: mocks.agentFindFirst } },
}));
vi.mock("@/lib/orchestration/agent-secrets", () => ({
  listSecrets: mocks.listSecrets,
  setSecret: mocks.setSecret,
  deleteSecret: mocks.deleteSecret,
}));

import { GET, POST } from "@/app/api/orchestration/secrets/route";

const AGENTS: Record<string, string> = {
  "agent-1": "executive",
  "agent-2": "delivery",
};

describe("orchestration secrets — workspaceId from session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizeRequest.mockResolvedValue({
      accessProfile: { userId: "u1", workspaceId: "executive", role: "EXEC" },
      workspace: { id: "executive" },
    } as never);
    mocks.listSecrets.mockResolvedValue([]);
    mocks.setSecret.mockResolvedValue({ id: "s1", key: "K", agentId: null });
    mocks.agentFindFirst.mockImplementation(async (args: {
      where: { id: string; workspaceId?: { in: string[] } };
    }) => {
      const ws = AGENTS[args.where.id];
      if (!ws) return null;
      return args.where.workspaceId?.in.includes(ws) ? { id: args.where.id } : null;
    });
  });

  it("GET: игнорирует query workspaceId, listSecrets с сессионным", async () => {
    const req = new NextRequest(
      "http://localhost/api/orchestration/secrets?workspaceId=delivery&agentId=agent-1"
    );
    await GET(req);
    expect(mocks.listSecrets).toHaveBeenCalledWith("executive", "agent-1");
  });

  it("POST: чужой agentId → 404, setSecret не вызывается", async () => {
    const req = new NextRequest(
      new Request("http://localhost/api/orchestration/secrets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: "delivery",
          key: "API_KEY",
          value: "secret",
          agentId: "agent-2",
        }),
      })
    );
    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(mocks.setSecret).not.toHaveBeenCalled();
  });

  it("POST: без auth → проброс authorize", async () => {
    mocks.authorizeRequest.mockResolvedValue(
      NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 }) as never
    );
    const req = new NextRequest(
      new Request("http://localhost/api/orchestration/secrets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "K", value: "v" }),
      })
    );
    expect((await POST(req)).status).toBe(401);
  });
});
