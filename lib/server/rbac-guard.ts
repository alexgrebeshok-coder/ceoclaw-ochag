import type { NextResponse } from "next/server";

import type { AuthorizedRequestContext } from "@/app/api/middleware/auth";
import { PermissionManager, type ActorType } from "@/lib/permissions";
import { jsonError } from "@/lib/server/api-utils";

export type GranularResourceAction = "create" | "update" | "delete" | "read";

export interface GranularCheckOptions {
  resource: string;
  action: GranularResourceAction;
  resourceId?: string;
  actorType?: ActorType;
}

/**
 * Unified granular RBAC guard — вызывается после coarse `authorizeRequest`.
 * Возвращает null если разрешено, NextResponse 403 если granular-слой блокирует.
 */
export async function requireGranularPermission(
  auth: AuthorizedRequestContext,
  options: GranularCheckOptions,
): Promise<NextResponse | null> {
  const { userId } = auth.accessProfile;
  const actorType = options.actorType ?? "user";
  let allowed = false;

  switch (options.action) {
    case "create":
      allowed = await PermissionManager.canPerform(
        userId,
        `${options.resource}:create`,
        undefined,
        actorType,
      );
      break;
    case "update":
      if (!options.resourceId) {
        return jsonError(500, "RBAC_MISCONFIGURED", "resourceId required for update check.");
      }
      allowed = await PermissionManager.canUpdate(userId, options.resource, options.resourceId);
      break;
    case "delete":
      if (!options.resourceId) {
        return jsonError(500, "RBAC_MISCONFIGURED", "resourceId required for delete check.");
      }
      allowed = await PermissionManager.canDelete(userId, options.resource, options.resourceId);
      break;
    case "read":
      allowed = await PermissionManager.canRead(userId, options.resource, options.resourceId);
      break;
  }

  if (!allowed) {
    return jsonError(403, "PERMISSION_DENIED", "Granular RBAC: action not permitted.");
  }

  return null;
}
