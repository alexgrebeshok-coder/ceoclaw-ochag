/**
 * Карта write-роутов с granular RBAC (поверх coarse authorizeRequest).
 * allowedRoles — slug'и из seed SYSTEM_ROLES (admin bypass через PermissionManager.isAdmin).
 * Сверено с prisma/seed-rbac-roles.ts, 02.07.2026.
 */

export type GranularPermission = `${string}:${"create" | "update" | "delete"}`;

export type RbacRouteEntry = {
  route: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  granular: GranularPermission;
  /** coarse PlatformRole, проходящие authorizeRequest на этом роуте (если задан) */
  coarseRoles?: string[];
  /** granular Role.slug с правом по seed permissions[] */
  allowedGranularRoles: string[];
};

export const RBAC_WIRED_WRITE_ROUTES: RbacRouteEntry[] = [
  {
    route: "/api/projects",
    method: "POST",
    granular: "project:create",
    coarseRoles: ["EXEC", "PM"],
    allowedGranularRoles: ["admin", "pm"],
  },
  {
    route: "/api/projects/[id]",
    method: "PUT",
    granular: "project:update",
    coarseRoles: ["EXEC", "PM"],
    allowedGranularRoles: ["admin", "pm"],
  },
  {
    route: "/api/projects/[id]",
    method: "DELETE",
    granular: "project:delete",
    coarseRoles: ["EXEC", "PM"],
    allowedGranularRoles: ["admin", "pm"],
  },
  {
    route: "/api/tasks",
    method: "POST",
    granular: "task:create",
    coarseRoles: ["EXEC", "PM", "OPS", "MEMBER"],
    allowedGranularRoles: ["admin", "pm", "foreman"],
  },
  {
    route: "/api/tasks/[id]",
    method: "PUT",
    granular: "task:update",
    coarseRoles: ["EXEC", "PM", "OPS", "MEMBER"],
    allowedGranularRoles: ["admin", "pm", "foreman"],
  },
  {
    route: "/api/tasks/[id]",
    method: "DELETE",
    granular: "task:delete",
    coarseRoles: ["EXEC", "PM", "OPS", "MEMBER"],
    allowedGranularRoles: ["admin", "pm", "foreman"],
  },
  {
    route: "/api/expenses",
    method: "POST",
    granular: "expense:create",
    coarseRoles: ["EXEC", "PM", "OPS", "FINANCE"],
    allowedGranularRoles: ["admin", "pm", "foreman", "finance"],
  },
  {
    route: "/api/expenses/[id]",
    method: "PATCH",
    granular: "expense:update",
    coarseRoles: ["EXEC", "PM", "OPS", "FINANCE"],
    allowedGranularRoles: ["admin", "pm", "foreman", "finance"],
  },
  {
    route: "/api/expenses/[id]",
    method: "DELETE",
    granular: "expense:delete",
    coarseRoles: ["EXEC", "PM", "FINANCE"],
    allowedGranularRoles: ["admin", "pm", "finance"],
  },
  {
    route: "/api/risks",
    method: "POST",
    granular: "risk:create",
    allowedGranularRoles: ["admin", "pm", "foreman"],
  },
  {
    route: "/api/risks/[id]",
    method: "PUT",
    granular: "risk:update",
    allowedGranularRoles: ["admin", "pm", "foreman"],
  },
  {
    route: "/api/risks/[id]",
    method: "DELETE",
    granular: "risk:delete",
    allowedGranularRoles: ["admin", "pm"],
  },
];

/** Количество HTTP handler'ов под granular RBAC (PUT/PATCH на risks/[id] — один handler). */
export const RBAC_WIRED_HANDLER_COUNT = RBAC_WIRED_WRITE_ROUTES.length;
