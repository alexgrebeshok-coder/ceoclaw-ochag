import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import { getYandexDiskAccessToken } from "@/lib/connectors/yandex-disk";

export async function resolveYandexDiskToken(
  request: NextRequest
): Promise<{ token: string } | NextResponse> {
  const authResult = await authorizeRequest(request, { requireSession: true });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const workspaceId = authResult.accessProfile.workspaceId ?? "executive";
  const token = await getYandexDiskAccessToken(workspaceId);
  if (!token) {
    return NextResponse.json({ error: "Yandex Disk is not connected" }, { status: 401 });
  }

  return { token };
}
