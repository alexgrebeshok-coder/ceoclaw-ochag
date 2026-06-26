import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Тест кеша PermissionManager (Фаза 1.2, docs/RBAC_GRANULAR_PLAN.md §4.2).
 * Покрывает: hit/miss (повторный чек не бьёт БД), истечение TTL, инвалидацию
 * после assignRole. Prisma замокан по паттерну permission-grants.test.ts.
 */

const mocks = vi.hoisted(() => ({
  prisma: {
    workspaceMembership: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    role: {
      findUnique: vi.fn(),
    },
    permissionGrant: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mocks.prisma,
}));

import { PermissionManager, clearPermissionCache } from "@/lib/permissions";

describe("PermissionManager cache (Фаза 1.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPermissionCache();
    // По умолчанию: нет memberships, нет грантов → всё запрещено.
    mocks.prisma.workspaceMembership.findMany.mockResolvedValue([]);
    mocks.prisma.permissionGrant.findMany.mockResolvedValue([]);
    mocks.prisma.role.findUnique.mockResolvedValue(null);
  });

  afterEach(() => {
    clearPermissionCache();
    vi.useRealTimers();
  });

  it("повторный чек того же актора берётся из кеша (1 БД-проход вместо 2+)", async () => {
    await PermissionManager.canPerform("user-1", "project:create");
    await PermissionManager.canPerform("user-1", "project:create");
    await PermissionManager.canPerform("user-1", "project:create");

    // getActorMemberships зовётся 1 раз, дальше — hit.
    expect(mocks.prisma.workspaceMembership.findMany).toHaveBeenCalledTimes(1);
  });

  it("разные action/resourceId — разные ключи (miss)", async () => {
    await PermissionManager.canPerform("user-1", "project:create");
    await PermissionManager.canPerform("user-1", "project:update", "p-1");
    await PermissionManager.canPerform("user-1", "task:read", "t-1");

    expect(mocks.prisma.workspaceMembership.findMany).toHaveBeenCalledTimes(3);
  });

  it("разные акторы — разные ключи (miss)", async () => {
    await PermissionManager.canPerform("user-1", "project:create");
    await PermissionManager.canPerform("user-2", "project:create");

    expect(mocks.prisma.workspaceMembership.findMany).toHaveBeenCalledTimes(2);
  });

  it("admin-bypass: role slug admin → true и кешируется (role.findUnique 1 раз)", async () => {
    mocks.prisma.workspaceMembership.findMany.mockResolvedValue([{ id: "wm-1", roleId: "role-admin" }]);
    mocks.prisma.role.findUnique.mockResolvedValue({ slug: "admin", permissions: ["*"] });

    const first = await PermissionManager.canPerform("user-1", "project:create");
    const second = await PermissionManager.canPerform("user-1", "project:create");

    expect(first).toBe(true);
    expect(second).toBe(true);
    expect(mocks.prisma.role.findUnique).toHaveBeenCalledTimes(1);
  });

  it("TTL: после истечения записи чек снова бьёт БД", async () => {
    vi.useFakeTimers();
    await PermissionManager.canPerform("user-1", "project:create");
    expect(mocks.prisma.workspaceMembership.findMany).toHaveBeenCalledTimes(1);

    // Сдвигаем время за пределы TTL (~60с + запас).
    vi.advanceTimersByTime(61_000);
    await PermissionManager.canPerform("user-1", "project:create");

    expect(mocks.prisma.workspaceMembership.findMany).toHaveBeenCalledTimes(2);
  });

  it("assignRole инвалидирует кеш актора (следующий чек — miss)", async () => {
    mocks.prisma.workspaceMembership.findUnique.mockResolvedValue({
      membership: { userId: "user-1" },
    });
    mocks.prisma.workspaceMembership.update.mockResolvedValue({ id: "wm-1", roleId: "role-2" });

    await PermissionManager.canPerform("user-1", "project:create");
    expect(mocks.prisma.workspaceMembership.findMany).toHaveBeenCalledTimes(1);

    await PermissionManager.assignRole("wm-1", "role-2");

    // Тот же чек после смены роли — снова БД-проход (инвалидация сработала).
    await PermissionManager.canPerform("user-1", "project:create");
    expect(mocks.prisma.workspaceMembership.findMany).toHaveBeenCalledTimes(2);
  });

  it("assignRole не инвалидирует чужой кеш", async () => {
    mocks.prisma.workspaceMembership.findUnique.mockResolvedValue({
      membership: { userId: "user-2" },
    });
    mocks.prisma.workspaceMembership.update.mockResolvedValue({ id: "wm-2", roleId: "role-2" });

    await PermissionManager.canPerform("user-1", "project:create");
    await PermissionManager.canPerform("user-2", "project:create");
    expect(mocks.prisma.workspaceMembership.findMany).toHaveBeenCalledTimes(2);

    await PermissionManager.assignRole("wm-2", "role-2");

    // user-1 остался в кеше → miss не происходит.
    await PermissionManager.canPerform("user-1", "project:create");
    expect(mocks.prisma.workspaceMembership.findMany).toHaveBeenCalledTimes(2);
  });
});
