import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import { disconnectYandexDisk } from "@/lib/connectors/yandex-disk";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const authResult = await authorizeRequest(request, { requireSession: true });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const workspaceId = authResult.accessProfile.workspaceId ?? "executive";
  const disconnected = await disconnectYandexDisk(workspaceId);

  return NextResponse.json({ disconnected });
}
