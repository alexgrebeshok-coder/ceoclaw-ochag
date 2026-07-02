import { NextRequest, NextResponse } from "next/server";

import { resolveYandexDiskToken } from "@/lib/connectors/yandex-disk-api";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const resolved = await resolveYandexDiskToken(request);
  if (resolved instanceof NextResponse) {
    return resolved;
  }

  const path = request.nextUrl.searchParams.get("path");
  if (!path) {
    return NextResponse.json({ error: "Missing path" }, { status: 400 });
  }

  try {
    const response = await fetch(
      `https://cloud-api.yandex.net/v1/disk/resources/download?path=${encodeURIComponent(path)}`,
      {
        headers: {
          Authorization: `OAuth ${resolved.token}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error("Failed to get download link");
    }

    const downloadLink = await response.json();
    return NextResponse.json(downloadLink);
  } catch (error) {
    console.error("Download link error:", error);
    return NextResponse.json({ error: "Failed to get download link" }, { status: 500 });
  }
}
