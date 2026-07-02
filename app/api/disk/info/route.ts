import { NextRequest, NextResponse } from "next/server";

import { resolveYandexDiskToken } from "@/lib/connectors/yandex-disk-api";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const resolved = await resolveYandexDiskToken(request);
  if (resolved instanceof NextResponse) {
    return resolved;
  }

  try {
    const response = await fetch("https://cloud-api.yandex.net/v1/disk", {
      headers: {
        Authorization: `OAuth ${resolved.token}`,
      },
    });

    if (!response.ok) {
      throw new Error("Failed to get disk info");
    }

    const diskInfo = await response.json();
    return NextResponse.json(diskInfo);
  } catch (error) {
    console.error("Disk info error:", error);
    return NextResponse.json({ error: "Failed to get disk info" }, { status: 500 });
  }
}
