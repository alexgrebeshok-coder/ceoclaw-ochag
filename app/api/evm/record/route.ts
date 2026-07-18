import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import { recordEvmSnapshot } from "@/lib/evm/snapshot-service";
import { isValidationError, validateBody } from "@/lib/server/api-validation";
import { databaseUnavailable, notFound, serverError } from "@/lib/server/api-utils";
import { getServerRuntimeState } from "@/lib/server/runtime-mode";
import { findProjectTenantScoped } from "@/lib/server/catalog-tenant-scoped";
import { recordEvmSchema } from "@/lib/validators/evm";

/**
 * Write endpoint for @ceoclaw/pm-mcp-core CeoclawApiAdapter.recordEVM (EVMData:
 * projectId/date/pv/ev/ac/bac). Counterpart to GET /api/evm/history, which reads
 * the same EvmSnapshot rows this writes.
 */
export async function POST(request: NextRequest) {
  const authResult = await authorizeRequest(request, { permission: "MANAGE_TASKS" });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const runtime = getServerRuntimeState();
  if (!runtime.databaseConfigured) {
    return databaseUnavailable(runtime.dataMode);
  }

  try {
    const parsed = await validateBody(request, recordEvmSchema);
    if (isValidationError(parsed)) {
      return parsed;
    }

    const project = await findProjectTenantScoped(authResult.accessProfile, parsed.projectId);
    if (!project) {
      return notFound("Project not found");
    }

    const { snapshot, metrics } = await recordEvmSnapshot(parsed.projectId, new Date(parsed.date), {
      pv: parsed.pv,
      ev: parsed.ev,
      ac: parsed.ac,
      bac: parsed.bac,
    });

    return NextResponse.json(
      { projectId: parsed.projectId, snapshot, metrics },
      { status: 201 }
    );
  } catch (error) {
    return serverError(error, "Failed to record EVM data.");
  }
}
