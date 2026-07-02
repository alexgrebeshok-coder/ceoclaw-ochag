/**
 * Revoke agent API key
 */
import { NextRequest, NextResponse } from "next/server";
import { authorizeRequest } from "@/app/api/middleware/auth";
import { revokeApiKey } from "@/lib/orchestration/agent-service";
import { getErrorMessage } from "@/lib/orchestration/error-utils";
import { findAgentTenantScoped } from "@/lib/server/catalog-tenant-scoped";

type Params = { params: Promise<{ id: string; keyId: string }> };

// DELETE /api/orchestration/agents/[id]/keys/[keyId]
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const authResult = await authorizeRequest(req, { permission: "RUN_AI_ACTIONS" });
    if (authResult instanceof NextResponse) return authResult;

    const { id, keyId } = await params;
    const agent = await findAgentTenantScoped(authResult.accessProfile, id);
    if (!agent) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }

    await revokeApiKey(keyId);
    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error, "Failed to revoke API key") }, { status: 500 });
  }
}
