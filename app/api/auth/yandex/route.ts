import { NextRequest, NextResponse } from "next/server";

import { authorizeRequest } from "@/app/api/middleware/auth";
import {
  buildYandexAuthorizeUrl,
  generateCodeChallenge,
  generateCodeVerifier,
  generateOAuthState,
  getYandexRedirectUri,
  setYandexOAuthCookies,
} from "@/lib/connectors/yandex-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authResult = await authorizeRequest(request, { requireSession: true });
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const clientId = process.env.YANDEX_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json({ error: "Yandex OAuth is not configured" }, { status: 503 });
  }

  const { accessProfile } = authResult;
  const workspaceId = accessProfile.workspaceId ?? "executive";
  const state = generateOAuthState();
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = generateCodeChallenge(codeVerifier);
  const redirectUri = getYandexRedirectUri();

  const authUrl = buildYandexAuthorizeUrl({
    state,
    codeChallenge,
    redirectUri,
    clientId,
  });

  const response = NextResponse.redirect(authUrl);
  setYandexOAuthCookies(response, { state, codeVerifier, workspaceId });
  return response;
}
