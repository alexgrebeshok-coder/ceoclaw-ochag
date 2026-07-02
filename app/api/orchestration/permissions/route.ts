import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import {
  grantPermission,
  revokePermission,
  listPermissions,
  setPermissions,
} from "@/lib/orchestration/permission-grants";
import { findAgentTenantScoped } from "@/lib/server/catalog-tenant-scoped";
import { prisma } from "@/lib/prisma";

async function requireTenantAgent(
  authResult: Awaited<ReturnType<typeof authorizeRequest>>,
  agentId: string
): Promise<NextResponse | null> {
  if (authResult instanceof NextResponse) return authResult;
  const agent = await findAgentTenantScoped(authResult.accessProfile, agentId);
  if (!agent) {
    return NextResponse.json({ error: "Agent not found" }, { status: 404 });
  }
  return null;
}

/**
 * GET /api/orchestration/permissions?agentId=X
 */
export async function GET(req: NextRequest) {
  const authResult = await authorizeRequest(req, { permission: "RUN_AI_ACTIONS" });
  if (authResult instanceof NextResponse) return authResult;

  const agentId = req.nextUrl.searchParams.get("agentId");
  if (!agentId) {
    return NextResponse.json({ error: "agentId required" }, { status: 400 });
  }

  const denied = await requireTenantAgent(authResult, agentId);
  if (denied) return denied;

  const grants = await listPermissions(agentId);
  return NextResponse.json({ grants });
}

/**
 * POST /api/orchestration/permissions
 */
export async function POST(req: NextRequest) {
  const authResult = await authorizeRequest(req, { permission: "RUN_AI_ACTIONS" });
  if (authResult instanceof NextResponse) return authResult;

  const body = await req.json();
  const { agentId } = body;

  if (!agentId) {
    return NextResponse.json({ error: "agentId required" }, { status: 400 });
  }

  const denied = await requireTenantAgent(authResult, agentId);
  if (denied) return denied;

  if (Array.isArray(body.grants)) {
    await setPermissions(agentId, body.grants);
    return NextResponse.json({ set: body.grants.length }, { status: 201 });
  }

  const { resource, action, scope } = body;
  if (!resource || !action) {
    return NextResponse.json({ error: "resource and action required" }, { status: 400 });
  }

  const grant = await grantPermission(agentId, resource, action, scope);
  return NextResponse.json({ grant }, { status: 201 });
}

/**
 * DELETE /api/orchestration/permissions
 * Body: { id }
 */
export async function DELETE(req: NextRequest) {
  const authResult = await authorizeRequest(req, { permission: "RUN_AI_ACTIONS" });
  if (authResult instanceof NextResponse) return authResult;

  const { id } = await req.json();
  if (!id) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }

  const grant = await prisma.permissionGrant.findUnique({
    where: { id },
    select: { agentId: true },
  });
  if (!grant) {
    return NextResponse.json({ error: "Permission grant not found" }, { status: 404 });
  }

  const denied = await requireTenantAgent(authResult, grant.agentId);
  if (denied) return denied;

  await revokePermission(id);
  return NextResponse.json({ revoked: true });
}
