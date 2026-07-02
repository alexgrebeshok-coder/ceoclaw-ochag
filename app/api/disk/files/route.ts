import { NextRequest, NextResponse } from "next/server";

import { resolveYandexDiskToken } from "@/lib/connectors/yandex-disk-api";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const resolved = await resolveYandexDiskToken(request);
  if (resolved instanceof NextResponse) {
    return resolved;
  }

  const path = request.nextUrl.searchParams.get("path") || "/";

  try {
    const response = await fetch(
      `https://cloud-api.yandex.net/v1/disk/resources?path=${encodeURIComponent(path)}&limit=100`,
      {
        headers: {
          Authorization: `OAuth ${resolved.token}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error("Failed to list files");
    }

    const fileList = await response.json();
    return NextResponse.json(fileList);
  } catch (error) {
    console.error("Disk files error:", error);
    return NextResponse.json({ error: "Failed to list files" }, { status: 500 });
  }
}
