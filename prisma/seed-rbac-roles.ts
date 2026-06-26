/**
 * Фаза 1.1 — seed системных granular-Role + bridge WorkspaceMembership.roleId.
 * Idempotent (upsert by slug; Role.slug @unique ГЛОБАЛЬНО → bridge ищет роль по slug
 * независимо от workspace). Аддитивно: НЕ трогает coarse Membership.role.
 * Запуск:  npx tsx prisma/seed-rbac-roles.ts   (или npm run seed:rbac)
 * Только локальная БД (режим: без prod-миграции). См. docs/RBAC_GRANULAR_PLAN.md §2, §4.1.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/** Системные granular-роли. permissions: "ресурс:действие" или "*"/"ресурс:*". */
export const SYSTEM_ROLES = [
  { slug: "admin", name: "Admin", permissions: ["*"] },
  {
    slug: "pm",
    name: "Project Manager",
    permissions: ["project:*", "task:*", "report:*", "expense:*", "risk:*", "user:read", "role:read"],
  },
  {
    slug: "foreman",
    name: "Foreman",
    permissions: ["project:read", "task:*", "expense:create", "expense:update", "risk:create", "risk:update"],
  },
  { slug: "finance", name: "Finance", permissions: ["project:read", "expense:*", "report:read"] },
  { slug: "viewer", name: "Viewer", permissions: ["project:read", "task:read", "report:read"] },
] as const;

/** coarse Membership.role (UPPER) → granular Role.slug. Неизвестное coarse → viewer (минимум прав). */
export const COARSE_TO_SLUG: Record<string, string> = {
  EXEC: "admin",
  PM: "pm",
  OPS: "foreman",
  FINANCE: "finance",
  MEMBER: "viewer",
};

/** Чистая функция маппинга — покрыта unit-тестом без БД. */
export function resolveSlug(coarseRole: string | null | undefined): string {
  const key = (coarseRole ?? "MEMBER").toUpperCase();
  return COARSE_TO_SLUG[key] ?? "viewer";
}

async function main() {
  // 1) upsert системных ролей (idempotent по slug)
  const roleBySlug: Record<string, string> = {};
  for (const r of SYSTEM_ROLES) {
    const role = await prisma.role.upsert({
      where: { slug: r.slug },
      update: { name: r.name, permissions: [...r.permissions], isSystem: true },
      create: {
        slug: r.slug,
        name: r.name,
        permissions: [...r.permissions],
        isSystem: true,
        workspaceId: "executive",
      },
    });
    roleBySlug[r.slug] = role.id;
  }
  console.log(`✅ Roles upserted: ${SYSTEM_ROLES.length} (${SYSTEM_ROLES.map((r) => r.slug).join(", ")})`);

  // 2) bridge: проставить roleId каждому WorkspaceMembership по coarse-роли.
  //    coarse берём из самого WorkspaceMembership.role, иначе из связанного Membership.role.
  const wms = await prisma.workspaceMembership.findMany({
    include: { membership: { select: { role: true } } },
  });
  let bridged = 0;
  let skipped = 0;
  for (const wm of wms) {
    const slug = resolveSlug(wm.role ?? wm.membership?.role);
    const targetRoleId = roleBySlug[slug];
    if (!targetRoleId) continue; // защитно: slug не среди системных
    if (wm.roleId === targetRoleId) {
      skipped++; // idempotent — уже проставлено
      continue;
    }
    await prisma.workspaceMembership.update({ where: { id: wm.id }, data: { roleId: targetRoleId } });
    bridged++;
  }
  console.log(`✅ Memberships bridged: ${bridged} (skipped ${skipped} already-correct, total ${wms.length})`);
}

// Запускать как скрипт, но НЕ при импорте из теста.
if (process.argv[1] && process.argv[1].endsWith("seed-rbac-roles.ts")) {
  main()
    .catch((e) => {
      console.error("❌ seed-rbac-roles failed:", e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
