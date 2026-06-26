import { describe, it, expect } from "vitest";
import { SYSTEM_ROLES, COARSE_TO_SLUG, resolveSlug } from "@/prisma/seed-rbac-roles";

/**
 * Unit-тест маппинга coarse → granular (без БД). Гарантирует, что bridge в seed-rbac-roles.ts
 * не оставит WorkspaceMembership без валидной системной роли. См. docs/RBAC_GRANULAR_PLAN.md §2.
 * Интеграционный тест seed/upsert (с mock @prisma/client) — добавить отдельно при желании.
 */
describe("RBAC seed: coarse → granular mapping", () => {
  const knownSlugs = new Set(SYSTEM_ROLES.map((r) => r.slug));

  it("каждый coarse-role маппится на существующий системный slug", () => {
    for (const [coarse, slug] of Object.entries(COARSE_TO_SLUG)) {
      expect(knownSlugs.has(slug), `coarse ${coarse} → ${slug} отсутствует в SYSTEM_ROLES`).toBe(true);
    }
  });

  it("покрыты все 5 платформенных coarse-ролей", () => {
    for (const coarse of ["EXEC", "PM", "OPS", "FINANCE", "MEMBER"]) {
      expect(COARSE_TO_SLUG[coarse], `нет маппинга для coarse ${coarse}`).toBeDefined();
    }
  });

  it("resolveSlug нормализует регистр и дефолтит на viewer", () => {
    expect(resolveSlug("EXEC")).toBe("admin");
    expect(resolveSlug("exec")).toBe("admin"); // регистр
    expect(resolveSlug("FINANCE")).toBe("finance");
    expect(resolveSlug(null)).toBe("viewer"); // нет роли → минимум прав
    expect(resolveSlug("UNKNOWN_ROLE")).toBe("viewer"); // неизвестное → viewer, не падение
  });

  it("admin = полный доступ, viewer = только read", () => {
    const admin = SYSTEM_ROLES.find((r) => r.slug === "admin");
    const viewer = SYSTEM_ROLES.find((r) => r.slug === "viewer");
    expect(admin?.permissions).toContain("*");
    expect(viewer?.permissions.every((p) => p.endsWith(":read"))).toBe(true);
  });

  it("у всех системных ролей есть name и непустые permissions", () => {
    for (const r of SYSTEM_ROLES) {
      expect(r.name.length).toBeGreaterThan(0);
      expect(r.permissions.length).toBeGreaterThan(0);
    }
  });
});
