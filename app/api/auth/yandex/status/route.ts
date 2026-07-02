import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import { getYandexDiskCredential } from "@/lib/connectors/yandex-disk";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authResult = await authorizeRequest(request, { requireSession: true });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const workspaceId = authResult.accessProfile.workspaceId ?? "executive";
  const credential = await getYandexDiskCredential(workspaceId);

  return NextResponse.json({
    connected: Boolean(credential?.isActive),
    accountEmail: credential?.accountEmail ?? null,
    accountLabel: credential?.accountLabel ?? null,
    tokenExpiresAt: credential?.tokenExpiresAt?.toISOString() ?? null,
  });
}
