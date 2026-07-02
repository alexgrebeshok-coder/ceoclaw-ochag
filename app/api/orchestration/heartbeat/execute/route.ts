/**
 * Heartbeat Execute API — internal endpoint called by daemon
 * POST /api/orchestration/heartbeat/execute
 *
 * Executes a HeartbeatRun that was created by the daemon scheduler.
 * This runs inside the Next.js process so it has access to all
 * AI execution infrastructure (agent-executor, cost-tracker, etc.)
 */
import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import { getErrorMessage } from "@/lib/orchestration/error-utils";
import { executeHeartbeatRun } from "@/lib/orchestration/heartbeat-executor";
import { jsonError } from "@/lib/server/api-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    const isProduction = process.env.NODE_ENV === "production";

    if (isProduction && !cronSecret) {
      return jsonError(
        500,
        "AUTH_NOT_CONFIGURED",
        "CRON_SECRET environment variable is required in production"
      );
    }

    const authResult = await authorizeRequest(req, {
      apiKey: cronSecret,
      permission: "RUN_SCHEDULED_DIGESTS",
      requireApiKey: true,
      workspaceId: "executive",
    });
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const body = await req.json();
    const { runId, agentId, workspaceId, wakeupRequestId, task } = body;

    if (!agentId || !workspaceId) {
      return NextResponse.json(
        { error: "agentId and workspaceId required" },
        { status: 400 }
      );
    }

    const result = await executeHeartbeatRun({
      runId,
      agentId,
      workspaceId,
      wakeupRequestId,
      invocationSource: "daemon",
      task,
    });

    return NextResponse.json({ result });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: getErrorMessage(error, "Heartbeat execution failed") },
      { status: 500 }
    );
  }
}
