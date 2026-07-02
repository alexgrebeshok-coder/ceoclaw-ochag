import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  heartbeatRunFindFirst: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/db", () => ({
  prisma: { heartbeatRun: { findFirst: mocks.heartbeatRunFindFirst } },
}));

import { GET } from "@/app/api/orchestration/runs/[runId]/route";

const RUNS: Record<string, { id: string; workspaceId: string }> = {
  "run-1": { id: "run-1", workspaceId: "executive" },
  "run-2": { id: "run-2", workspaceId: "delivery" },
};

function authContext(workspaceId: string | undefined) {
  return {
    accessProfile: {
      organizationSlug: "ceoclaw-demo",
      userId: "user-1",
      name: "Test",
      role: "PM",
      workspaceId,
    },
    workspace: { id: workspaceId ?? "executive" },
  };
}

describe("orchestration runs GET — tenant scoping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.heartbeatRunFindFirst.mockImplementation(
      async (args: { where: { id: string; workspaceId?: { in: string[] } } }) => {
        const row = RUNS[args.where.id];
        if (!row) return null;
        const allowed = args.where.workspaceId?.in ?? [];
        return allowed.includes(row.workspaceId)
          ? { id: row.id, workspaceId: row.workspaceId, agent: null, events: [], checkpoints: [], replayOfRun: null, replayRuns: [], deadLetterJobs: [], workflowStep: null, outgoingDelegations: [], incomingDelegations: [] }
          : null;
      }
    );
  });

  it("чужой workspace → 404", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const res = await GET(
      new NextRequest("http://localhost/api/orchestration/runs/run-2"),
      { params: Promise.resolve({ runId: "run-2" }) }
    );
    expect(res.status).toBe(404);
    expect(mocks.heartbeatRunFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "run-2", workspaceId: { in: ["executive"] } },
      })
    );
  });

  it("свой workspace → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const res = await GET(
      new NextRequest("http://localhost/api/orchestration/runs/run-1"),
      { params: Promise.resolve({ runId: "run-1" }) }
    );
    expect(res.status).toBe(200);
  });

  it("без ws → 404 без БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);
    const res = await GET(
      new NextRequest("http://localhost/api/orchestration/runs/run-1"),
      { params: Promise.resolve({ runId: "run-1" }) }
    );
    expect(res.status).toBe(404);
    expect(mocks.heartbeatRunFindFirst).not.toHaveBeenCalled();
  });
});
