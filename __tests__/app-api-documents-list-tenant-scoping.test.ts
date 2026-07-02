import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  projectFindFirst: vi.fn(),
  documentFindMany: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: { findFirst: mocks.projectFindFirst },
    document: { findMany: mocks.documentFindMany },
  },
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));

import { GET } from "@/app/api/documents/route";

const PROJECTS: Record<string, { id: string; workspaceId: string }> = {
  "project-1": { id: "project-1", workspaceId: "executive" },
  "project-2": { id: "project-2", workspaceId: "delivery" },
};

const DOCS: Record<string, { id: string; projectId: string; workspaceId: string }> = {
  "doc-1": { id: "doc-1", projectId: "project-1", workspaceId: "executive" },
  "doc-2": { id: "doc-2", projectId: "project-2", workspaceId: "delivery" },
};

function docRecord(id: string) {
  const row = DOCS[id];
  return {
    id: row.id,
    title: "Doc",
    description: null,
    filename: "doc.pdf",
    url: "#",
    type: "pdf",
    size: 100,
    ownerId: null,
    projectId: row.projectId,
    createdAt: new Date(),
    updatedAt: new Date(),
    project: { id: row.projectId, name: "P" },
    owner: null,
  };
}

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

function getRequest(projectId: string | null) {
  const url =
    projectId != null
      ? `http://localhost/api/documents?projectId=${projectId}`
      : "http://localhost/api/documents";
  return new NextRequest(new Request(url, { method: "GET" }));
}

describe("documents (list) GET — tenant scoping (аудит C2, IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.projectFindFirst.mockImplementation(
      async (args: { where: { id: string; workspaceId?: { in: string[] } } }) => {
        const record = PROJECTS[args.where.id];
        if (!record) return null;
        const allowed = args.where.workspaceId?.in ?? [];
        return allowed.includes(record.workspaceId) ? { id: record.id } : null;
      }
    );
    mocks.documentFindMany.mockImplementation(
      async (args: {
        where: { projectId?: string; project?: { workspaceId?: { in: string[] } } };
      }) => {
        const allowed = args.where?.project?.workspaceId?.in ?? [];
        const projectFilter = args.where?.projectId;
        return Object.values(DOCS)
          .filter((r) => allowed.includes(r.workspaceId))
          .filter((r) => (projectFilter ? r.projectId === projectFilter : true))
          .map((r) => docRecord(r.id));
      }
    );
  });

  it("чужой projectId → 404", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const res = await GET(getRequest("project-2"));
    expect(res.status).toBe(404);
    expect(mocks.documentFindMany).not.toHaveBeenCalled();
  });

  it("свой projectId → 200", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const res = await GET(getRequest("project-1"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0].id).toBe("doc-1");
  });

  it("без projectId → только свои documents", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);
    const res = await GET(getRequest(null));
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0].id).toBe("doc-1");
  });

  it("без воркспейса → 200 пустой без БД", async () => {
    mocks.authorizeRequest.mockResolvedValue(authContext(undefined) as never);
    const res = await GET(getRequest("project-1"));
    expect(res.status).toBe(200);
    expect(mocks.documentFindMany).not.toHaveBeenCalled();
    expect(await res.json()).toEqual([]);
  });
});
