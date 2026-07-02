import { NextRequest, NextResponse } from "next/server";

import { resolveYandexDiskToken } from "@/lib/connectors/yandex-disk-api";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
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
      `https://cloud-api.yandex.net/v1/disk/resources/upload?path=${encodeURIComponent(path)}&overwrite=true`,
      {
        headers: {
          Authorization: `OAuth ${resolved.token}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error("Failed to get upload link");
    }

    const uploadLink = await response.json();
    return NextResponse.json(uploadLink);
  } catch (error) {
    console.error("Upload link error:", error);
    return NextResponse.json({ error: "Failed to get upload link" }, { status: 500 });
  }
}
