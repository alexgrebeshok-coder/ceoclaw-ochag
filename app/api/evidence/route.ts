import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import {
  getEvidenceLedgerOverview,
  upsertEvidenceRecords,
  type EvidenceUpsertInput,
} from "@/lib/evidence";
import { serverError } from "@/lib/server/api-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseUpsertBody(body: unknown): EvidenceUpsertInput[] {
  const items = Array.isArray(body) ? body : [body];
  return items.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw new Error(`Invalid evidence payload at index ${index}`);
    }
    const record = item as EvidenceUpsertInput;
    if (!record.sourceType || !record.entityType || !record.entityRef || !record.title || !record.observedAt) {
      throw new Error(`Missing required evidence fields at index ${index}`);
    }
    if (typeof record.confidence !== "number" || !record.verificationStatus) {
      throw new Error(`Invalid confidence or verificationStatus at index ${index}`);
    }
    return record;
  });
}

export async function GET(request: NextRequest) {
  const authResult = await authorizeRequest(request, {
    permission: "VIEW_CONNECTORS",
    workspaceId: "executive",
  });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const { searchParams } = request.nextUrl;
  const limit = Number(searchParams.get("limit") ?? "8");
  const verificationStatus = searchParams.get("verificationStatus") ?? undefined;
  const entityType = searchParams.get("entityType") ?? undefined;
  const entityRef = searchParams.get("entityRef") ?? undefined;
  const projectId = searchParams.get("projectId") ?? undefined;

  const overview = await getEvidenceLedgerOverview({
    ...(Number.isFinite(limit) ? { limit } : {}),
    ...(verificationStatus ? { verificationStatus: verificationStatus as "reported" | "observed" | "verified" } : {}),
    ...(entityType ? { entityType } : {}),
    ...(entityRef ? { entityRef } : {}),
    ...(projectId ? { projectId } : {}),
  });

  return NextResponse.json(overview);
}

export async function POST(request: NextRequest) {
  const authResult = await authorizeRequest(request, {
    requireApiKey: true,
    workspaceId: "executive",
  });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  try {
    const body = await request.json();
    const inputs = parseUpsertBody(body);
    const records = await upsertEvidenceRecords(inputs);
    return NextResponse.json({ count: records.length, records });
  } catch (error) {
    return serverError(error, "Failed to upsert evidence records.", "EVIDENCE_UPSERT_FAILED");
  }
}
