import type { AccessProfile } from "@/lib/auth/access-profile";

/**
 * Multi-tenant data-access scope — Волна 1, аудит C2 (массовый IDOR).
 *
 * CEOClaw multi-tenant по workspace: `Organization → Workspace`. Любое чтение
 * tenant-scoped ресурса ОБЯЗАНО ограничивать `workspaceId` доступными воркспейсами
 * актора — иначе любой аутентифицированный пользователь читает/правит чужие данные,
 * перебирая UUID (IDOR). Этот модуль — единая точка для этого ограничения,
 * чтобы его нельзя было забыть в месте вызова.
 *
 * Сегодня у сессии один активный воркспейс (`accessProfile.workspaceId`, уже
 * провалидирован по ролевой политике в `authorizeRequest` → `resolveAccessibleWorkspace`).
 * Когда membership вырастет до нескольких воркспейсов — расширяем
 * `accessibleWorkspaceIds` здесь; места вызовов массивная форма уже потребляет,
 * так что правка роутов не понадобится.
 *
 * Использовать с `findFirst` (НЕ `findUnique`): Prisma findUnique принимает только
 * уникальные поля, а `workspaceId` не входит в уникальный ключ Project и др.
 */

/**
 * Workspace IDs, доступные актору для чтения данных. Пусто = нет доступа.
 *
 * @see lib/auth/access-profile.ts — источник `accessProfile.workspaceId`.
 */
export async function accessibleWorkspaceIds(
  profile: AccessProfile
): Promise<string[]> {
  // Сегодня: один активный воркспейс на сессию. Массив — задел под multi-workspace
  // membership без изменения мест вызова.
  return profile.workspaceId ? [profile.workspaceId] : [];
}

/**
 * Готовое `where`-условие tenant-scoping для композиции с другими фильтрами:
 *
 * ```ts
 * await prisma.project.findFirst({
 *   where: { id, ...tenantWhereClause(profile) },
 * });
 * ```
 */
export async function tenantWhereClause(
  profile: AccessProfile
): Promise<{ workspaceId: { in: string[] } }> {
  return { workspaceId: { in: await accessibleWorkspaceIds(profile) } };
}
