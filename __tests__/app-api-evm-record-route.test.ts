import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * POST /api/evm/record — new write endpoint for @ceoclaw/pm-mcp-core
 * CeoclawApiAdapter.recordEVM (previously 404: route didn't exist, see
 * packages/pm-mcp-core/README.md "Migration status").
 *
 * Covers: auth/tenant-scope rejects a project outside the caller's workspace,
 * zod rejects malformed bodies, and a valid record round-trips through
 * GET /api/evm/history (same EvmSnapshot table).
 */

const mocks = vi.hoisted(() => ({
  authorizeRequest: vi.fn(),
  findProjectTenantScoped: vi.fn(),
  evmUpsert: vi.fn(),
  evmFindMany: vi.fn(),
}));

vi.mock("@/app/api/middleware/auth", () => ({ authorizeRequest: mocks.authorizeRequest }));
vi.mock("@/lib/server/catalog-tenant-scoped", () => ({
  findProjectTenantScoped: mocks.findProjectTenantScoped,
}));
vi.mock("@/lib/server/runtime-mode", () => ({
  getServerRuntimeState: () => ({ databaseConfigured: true, dataMode: "live" }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    evmSnapshot: {
      upsert: mocks.evmUpsert,
      findMany: mocks.evmFindMany,
    },
  },
}));

import { POST as recordEvm } from "@/app/api/evm/record/route";
import { GET as getEvmHistory } from "@/app/api/evm/history/route";

type Row = {
  id: string;
  projectId: string;
  date: Date;
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  cpi: number | null;
  spi: number | null;
  eac: number | null;
  tcpi: number | null;
  createdAt: Date;
};

let store: Row[] = [];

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

function postRequest(body: unknown) {
  return new NextRequest(
    new Request("http://localhost/api/evm/record", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

function historyRequest(projectId: string) {
  return new NextRequest(new Request(`http://localhost/api/evm/history?projectId=${projectId}`));
}

const validBody = {
  projectId: "project-1",
  date: "2026-07-18",
  pv: 50000,
  ev: 45000,
  ac: 48000,
  bac: 100000,
};

describe("POST /api/evm/record", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store = [];
    mocks.authorizeRequest.mockResolvedValue(authContext("executive") as never);

    mocks.evmUpsert.mockImplementation(async (args: { where: { projectId_date: { projectId: string; date: Date } }; update: Partial<Row>; create: Row }) => {
      const { projectId, date } = args.where.projectId_date;
      const idx = store.findIndex((r) => r.projectId === projectId && r.date.getTime() === date.getTime());
      if (idx >= 0) {
        store[idx] = { ...store[idx]!, ...args.update };
        return store[idx];
      }
      const row: Row = { ...args.create, createdAt: new Date() };
      store.push(row);
      return row;
    });

    mocks.evmFindMany.mockImplementation(
      async (args: { where: { projectId: string; date: { gte: Date; lte: Date } } }) => {
        return store
          .filter(
            (r) =>
              r.projectId === args.where.projectId &&
              r.date.getTime() >= args.where.date.gte.getTime() &&
              r.date.getTime() <= args.where.date.lte.getTime()
          )
          .sort((a, b) => a.date.getTime() - b.date.getTime());
      }
    );
  });

  it("чужой tenant → 404, ничего не пишется", async () => {
    mocks.findProjectTenantScoped.mockResolvedValue(null);

    const res = await recordEvm(postRequest(validBody));

    expect(res.status).toBe(404);
    expect(mocks.evmUpsert).not.toHaveBeenCalled();
  });

  it("мусор в теле → 400 (zod), tenant-check не вызывается", async () => {
    const res = await recordEvm(
      postRequest({ projectId: "project-1", date: "not-a-date", pv: "not-a-number" })
    );

    expect(res.status).toBe(400);
    expect(mocks.findProjectTenantScoped).not.toHaveBeenCalled();
    expect(mocks.evmUpsert).not.toHaveBeenCalled();
  });

  it("отрицательные значения → 400 (zod nonnegative)", async () => {
    const res = await recordEvm(postRequest({ ...validBody, ac: -1 }));

    expect(res.status).toBe(400);
    expect(mocks.evmUpsert).not.toHaveBeenCalled();
  });

  it("валидная запись сохраняется и видна через GET /api/evm/history", async () => {
    mocks.findProjectTenantScoped.mockResolvedValue({ id: "project-1" });

    const postRes = await recordEvm(postRequest(validBody));
    expect(postRes.status).toBe(201);
    const postJson = await postRes.json();
    expect(postJson.snapshot.pv).toBe(50000);
    expect(postJson.metrics.CV).toBe(-3000);

    const historyRes = await getEvmHistory(historyRequest("project-1"));
    expect(historyRes.status).toBe(200);
    const historyJson = await historyRes.json();
    expect(historyJson.snapshots).toHaveLength(1);
    expect(historyJson.snapshots[0].pv).toBe(50000);
    expect(historyJson.snapshots[0].ev).toBe(45000);
    expect(historyJson.snapshots[0].ac).toBe(48000);
    expect(historyJson.snapshots[0].bac).toBe(100000);
  });
});
