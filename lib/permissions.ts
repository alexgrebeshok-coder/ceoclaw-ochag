/**
 * Permission Manager - Role-Based Access Control (RBAC) for CEOClaw
 *
 * Provides fine-grained permissions for projects, tasks, expenses, and more.
 *
 * Usage:
 * ```typescript
 * import { PermissionManager } from '@/lib/permissions';
 *
 * // Check if user can perform action
 * const canCreate = await PermissionManager.canPerform(userId, 'project:create', projectId);
 * if (!canCreate) {
 *   throw new Error('Forbidden');
 * }
 *
 * // Check if user is admin
 * const isAdmin = await PermissionManager.isAdmin(userId);
 * ```
 */

import { prisma } from './prisma';
import { coerceRoleSlug } from './prisma/enum-coercion';

export type ActorType = 'user' | 'agent';
export type ResourceAction = 'read' | 'write' | 'delete' | '*';

/**
 * TTL-кеш результатов granular-чеков (Фаза 1.2, см. docs/RBAC_GRANULAR_PLAN.md §4.2).
 *
 * canPerform делает несколько БД-запросов на каждый чек (memberships + role per membership +
 * grants). На write-точках пилота чек один на запрос — приемлемо, но без кеша повторные чеки
 * одного актора (в пределах TTL) снова бьют БД. In-memory Map с TTL ~60с + ручная инвалидация
 * в assignRole() даёт 1 БД-проход на уникальный чек в пределах TTL.
 *
 * Ключ — actor+action+resource, значение — { val, exp }. Процесс-локальный (dev/serverless);
 * не претендует на распределённую консистентность — granular-слой аддитивен поверх coarse-auth.
 */
const PERM_CACHE_TTL_MS = 60_000;
type CacheEntry = { val: boolean; exp: number };
const permissionCache = new Map<string, CacheEntry>();

function permCacheKey(
  actorType: ActorType,
  actorId: string,
  action: string,
  resourceId?: string
): string {
  return `${actorType}:${actorId}:${action}:${resourceId ?? ''}`;
}

function readPermCache(key: string): boolean | undefined {
  const entry = permissionCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.exp) {
    permissionCache.delete(key);
    return undefined;
  }
  return entry.val;
}

function writePermCache(key: string, val: boolean): void {
  permissionCache.set(key, { val, exp: Date.now() + PERM_CACHE_TTL_MS });
}

/** Инвалидация всех закешированных чеков актора (например, после смены роли). */
function invalidateActor(actorId: string): void {
  // Ключ вида "<actorType>:<actorId>:<action>:<resource>" — actorId это 2-й сегмент.
  for (const key of permissionCache.keys()) {
    const segments = key.split(':');
    if (segments[1] === actorId) {
      permissionCache.delete(key);
    }
  }
}

/** Сбросить весь кеш (тесты / административный сброс). */
export function clearPermissionCache(): void {
  permissionCache.clear();
}

/**
 * Permission scope types
 */
export enum ScopeType {
  ALL = '*',
  PROJECT = 'project',
  TASK = 'task',
  EXPENSE = 'expense',
  RISK = 'risk',
  REPORT = 'report',
  USER = 'user',
  ROLE = 'role',
}

export class PermissionManager {
  /**
   * Check if actor has permission to perform action on resource
   */
  static async canPerform(
    actorId: string,
    action: string,
    resourceId?: string,
    actorType: ActorType = 'user'
  ): Promise<boolean> {
    // 0. TTL-кеш: 1 БД-проход на уникальный чек в пределах TTL (Фаза 1.2).
    const cacheKey = permCacheKey(actorType, actorId, action, resourceId);
    const cached = readPermCache(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    const allowed = await this.canPerformUncached(actorId, action, resourceId, actorType);
    writePermCache(cacheKey, allowed);
    return allowed;
  }

  /**
   * Внутренний чек без кеша. Один БД-проход по memberships вместо прежних 5+:
   * memberships получаются ОДИН раз и переиспользуются для admin-проверки и role-проверки
   * (раньше isAdmin() отдельно звал getActorMemberships() — дублирующий findMany).
   */
  private static async canPerformUncached(
    actorId: string,
    action: string,
    resourceId: string | undefined,
    actorType: ActorType
  ): Promise<boolean> {
    // 1. Получаем memberships один раз (для агентов — [], их доступ = только гранты).
    const memberships = await this.getActorMemberships(actorId, actorType);

    // 2. Проверяем роли: admin bypass + совпадение permission (один цикл вместо двух проходов).
    for (const membership of memberships) {
      if (!membership.roleId) continue;
      const role = await prisma.role.findUnique({
        where: { id: membership.roleId },
      });
      if (!role) continue;

      if (role.slug === 'admin' || this.hasPermission(role.permissions, action, resourceId)) {
        return true;
      }
    }

    // 3. Динамические гранты (для агентов — основной путь доступа).
    const grants = await this.getDynamicGrants(actorId, action, resourceId);
    return grants.length > 0;
  }

  /**
   * Check if a role has permission
   */
  private static hasPermission(
    permissions: string[],
    requiredAction: string,
    resourceId?: string
  ): boolean {
    for (const permission of permissions) {
      // A bare "*" grants everything (e.g. a custom super-role).
      if (permission === '*') return true;

      const [resource, action] = permission.split(':');

      // Wildcard permissions
      if (action === '*') {
        // Can do anything
        if (resource === '*') return true;
        // Can do anything on this resource type
        if (resource === this.getResourceType(requiredAction)) return true;
      }

      // Specific action check
      if (
        resource === this.getResourceType(requiredAction) &&
        action === this.getAction(requiredAction)
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get actor's roles and workspace memberships
   */
  private static async getActorMemberships(actorId: string, actorType: ActorType) {
    // Agents don't have workspace memberships/roles — their access comes from
    // dynamic PermissionGrants (see getDynamicGrants). Return an empty list so
    // callers can iterate uniformly.
    if (actorType !== 'user') {
      return [];
    }

    // WorkspaceMembership links to a user through Membership, so filter via the relation.
    return await prisma.workspaceMembership.findMany({
      where: { membership: { userId: actorId } },
    });
  }

  /**
   * Get dynamic permission grants for actor
   */
  private static async getDynamicGrants(
    actorId: string,
    action: string,
    resourceId?: string
  ): Promise<any[]> {
    if (!actorId) return [];

    return await prisma.permissionGrant.findMany({
      where: {
        agentId: actorId,
        resource: this.getResourceType(action),
        action: this.getAction(action),
        scope: resourceId || '*',
        OR: [
          { expiresAt: null }, // never expires
          { expiresAt: { gt: new Date() } },
        ],
      },
    });
  }

  /**
   * Check if actor is admin
   */
  static async isAdmin(actorId: string, actorType: ActorType = 'user'): Promise<boolean> {
    const memberships = await this.getActorMemberships(actorId, actorType);

    for (const membership of memberships) {
      if (membership.roleId) {
        const role = await prisma.role.findUnique({
          where: { id: membership.roleId },
        });

        if (role?.slug === 'admin') return true;
      }
    }

    return false;
  }

  /**
   * Get all roles available in organization
   */
  static async getOrganizationRoles(organizationId: string) {
    return await prisma.role.findMany({
      where: {
        organizationId: organizationId || undefined,
        isSystem: false, // Exclude system roles
      },
      orderBy: {
        name: 'asc',
      },
    });
  }

  /**
   * Get all roles available in workspace
   */
  static async getWorkspaceRoles(workspaceId: string) {
    return await prisma.role.findMany({
      where: {
        workspaceId: workspaceId || 'executive',
        isSystem: true, // Get system roles by default
      },
      orderBy: {
        name: 'asc',
      },
    });
  }

  /**
   * Assign role to workspace membership
   */
  static async assignRole(membershipId: string, roleId: string) {
    // Инвалидация кеша чеков: смена роли меняет разрешения актора (Фаза 1.2).
    // Определяем actorId по membership до апдейта, чтобы сбросить именно его ключи.
    const before = await prisma.workspaceMembership.findUnique({
      where: { id: membershipId },
      select: { membership: { select: { userId: true } } },
    });
    const result = await prisma.workspaceMembership.update({
      where: { id: membershipId },
      data: {
        roleId: roleId,
      },
    });
    if (before?.membership?.userId) {
      invalidateActor(before.membership.userId);
    }
    return result;
  }

  /**
   * Get resource type from action
   */
  private static getResourceType(action: string): string {
    const prefixes: Record<string, string> = {
      project: 'project',
      task: 'task',
      expense: 'expense',
      risk: 'risk',
      user: 'user',
      role: 'role',
      report: 'report',
    };

    for (const [prefix, resourceType] of Object.entries(prefixes)) {
      if (action.startsWith(prefix + ':')) {
        return resourceType;
      }
    }

    return '*';
  }

  /**
   * Get action from full action string
   */
  private static getAction(action: string): string {
    const parts = action.split(':');
    return parts.length === 2 ? parts[1] : '*';
  }

  /**
   * Check if user can create resource
   */
  static async canCreate(actorId: string, resourceType: string, projectId?: string): Promise<boolean> {
    return this.canPerform(actorId, `${resourceType}:create`, undefined);
  }

  /**
   * Check if user can update resource
   */
  static async canUpdate(
    actorId: string,
    resourceType: string,
    resourceId: string,
    projectId?: string
  ): Promise<boolean> {
    return this.canPerform(actorId, `${resourceType}:update`, resourceId);
  }

  /**
   * Check if user can delete resource
   */
  static async canDelete(actorId: string, resourceType: string, resourceId: string, projectId?: string): Promise<boolean> {
    return this.canPerform(actorId, `${resourceType}:delete`, resourceId);
  }

  /**
   * Check if user can read resource
   */
  static async canRead(actorId: string, resourceType: string, resourceId?: string, projectId?: string): Promise<boolean> {
    return this.canPerform(actorId, `${resourceType}:read`, resourceId);
  }

  /**
   * Get all available permissions for a role
   */
  static async getRolePermissions(roleSlug: string) {
    const slug = coerceRoleSlug(roleSlug);
    if (!slug) return [];

    const role = await prisma.role.findUnique({
      where: { slug },
    });

    if (!role) return [];

    return role.permissions;
  }
}

/**
 * Permission helper functions
 */

export const PermissionUtils = {
  /**
   * Format permission as {resource}:{action}
   */
  formatPermission(resource: string, action: string): string {
    return `${resource}:${action}`;
  },

  /**
   * Parse permission string into resource and action
   */
  parsePermission(permission: string): { resource: string; action: string } | null {
    const parts = permission.split(':');
    if (parts.length !== 2) return null;

    return {
      resource: parts[0],
      action: parts[1],
    };
  },

  /**
   * Check if permission wildcard matches
   */
  matchesWildcard(permission: string, requiredResource: string, requiredAction: string): boolean {
    // A bare "*" grants everything.
    if (permission === '*') return true;

    const [resource, action] = permission.split(':');

    if (action === '*') {
      // Wildcard action matches any action for this resource
      if (resource === '*') return true; // Can do anything
      if (resource === requiredResource) return true; // Can do anything on this resource
      return false;
    }

    // Specific permission must match both resource and action
    return resource === requiredResource && action === requiredAction;
  },

  /**
   * Get default role permissions
   */
  getDefaultPermissions(): Record<string, string[]> {
    return {
      admin: ['*'],
      pm: ['project:read', 'project:write', 'project:*', 'task:*', 'user:*', 'role:*', 'expense:create', 'expense:update', 'expense:delete'],
      foreman: ['project:read', 'task:*', 'expense:create', 'expense:update', 'risk:create', 'risk:update'],
      engineer: ['project:read', 'task:read', 'report:read'],
      viewer: ['project:read', 'task:read', 'report:read'],
      external: ['project:read', 'task:read', 'report:read'],
    };
  },
};
