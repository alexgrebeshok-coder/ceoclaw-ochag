import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  timeEntryFindFirst: vi.fn(),
  timeEntryUpdate: vi.fn(),
  timeEntryDelete: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    timeEntry: { update: mocks.timeEntryUpdate, delete: mocks.timeEntryDelete },
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: { timeEntry: { findFirst: mocks.timeEntryFindFirst } },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { PUT as stopTimer, DELETE as deleteEntry } from "@/app/api/time-entries/[id]/route";

const STORE: Record<string, string> = {
  "te-1": "executive",
  "te-2": "delivery",
};

function auth(workspaceId: string) {
  return {
    accessProfile: { userId: "u1", name: "T", role: "PM", workspaceId, organizationSlug: "demo" },
    workspace: { id: workspaceId },
  };
}

describe("time-entries write — tenant scoping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorizeRequest.mockResolvedValue(auth("executive") as never);
    mocks.timeEntryFindFirst.mockImplementation(async (args: {
      where: { id: string; task?: { project?: { workspaceId?: { in: string[] } } } };
    }) => {
      const ws = STORE[args.where.id];
      if (!ws) return null;
      const allowed = args.where.task?.project?.workspaceId?.in ?? [];
      if (!allowed.includes(ws)) return null;
      return { id: args.where.id, startTime: new Date(), endTime: null };
    });
    mocks.timeEntryUpdate.mockResolvedValue({
      id: "te-1",
      task: null,
      member: null,
    });
    mocks.timeEntryDelete.mockResolvedValue({});
  });

  it("PUT: чужой → 404", async () => {
    const req = new NextRequest(
      new Request("http://localhost/api/time-entries/te-2", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect((await stopTimer(req, { params: Promise.resolve({ id: "te-2" }) })).status).toBe(404);
    expect(mocks.timeEntryUpdate).not.toHaveBeenCalled();
  });

  it("DELETE: свой → 200", async () => {
    const req = new NextRequest(
      new Request("http://localhost/api/time-entries/te-1", { method: "DELETE" })
    );
    expect((await deleteEntry(req, { params: Promise.resolve({ id: "te-1" }) })).status).toBe(200);
    expect(mocks.timeEntryDelete).toHaveBeenCalled();
  });
});
