import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import { setSecret, listSecrets, deleteSecret } from "@/lib/orchestration/agent-secrets";
import { findAgentTenantScoped } from "@/lib/server/catalog-tenant-scoped";

/**
 * GET /api/orchestration/secrets?agentId=Y
 * Lists secret keys (values are never returned). workspaceId — из сессии.
 */
export async function GET(req: NextRequest) {
  const authResult = await authorizeRequest(req, { permission: "RUN_AI_ACTIONS" });
  if (authResult instanceof NextResponse) return authResult;

  const workspaceId = authResult.accessProfile.workspaceId;
  if (!workspaceId) {
    return NextResponse.json({ error: "Workspace not resolved" }, { status: 403 });
  }

  const agentId = req.nextUrl.searchParams.get("agentId") ?? undefined;
  if (agentId) {
    const agent = await findAgentTenantScoped(authResult.accessProfile, agentId);
    if (!agent) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }
  }

  const secrets = await listSecrets(workspaceId, agentId);
  return NextResponse.json({ secrets });
}

/**
 * POST /api/orchestration/secrets
 * Body: { key, value, agentId? } — workspaceId из сессии, не из body.
 */
export async function POST(req: NextRequest) {
  const authResult = await authorizeRequest(req, { permission: "RUN_AI_ACTIONS" });
  if (authResult instanceof NextResponse) return authResult;

  const workspaceId = authResult.accessProfile.workspaceId;
  if (!workspaceId) {
    return NextResponse.json({ error: "Workspace not resolved" }, { status: 403 });
  }

  const { key, value, agentId } = await req.json();

  if (!key || !value) {
    return NextResponse.json({ error: "key and value required" }, { status: 400 });
  }

  if (agentId) {
    const agent = await findAgentTenantScoped(authResult.accessProfile, agentId);
    if (!agent) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }
  }

  if (!/^[A-Za-z0-9_-]+$/.test(key)) {
    return NextResponse.json({ error: "Key must be alphanumeric (A-Z, 0-9, _, -)" }, { status: 400 });
  }

  const secret = await setSecret(workspaceId, key, value, agentId);
  return NextResponse.json(
    {
      secret: { id: secret.id, key: secret.key, agentId: secret.agentId },
    },
    { status: 201 }
  );
}

/**
 * DELETE /api/orchestration/secrets
 * Body: { key } — workspaceId из сессии.
 */
export async function DELETE(req: NextRequest) {
  const authResult = await authorizeRequest(req, { permission: "RUN_AI_ACTIONS" });
  if (authResult instanceof NextResponse) return authResult;

  const workspaceId = authResult.accessProfile.workspaceId;
  if (!workspaceId) {
    return NextResponse.json({ error: "Workspace not resolved" }, { status: 403 });
  }

  const { key } = await req.json();
  if (!key) {
    return NextResponse.json({ error: "key required" }, { status: 400 });
  }

  await deleteSecret(workspaceId, key);
  return NextResponse.json({ deleted: true });
}
