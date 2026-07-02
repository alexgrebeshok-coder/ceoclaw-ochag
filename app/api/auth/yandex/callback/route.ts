import { NextRequest, NextResponse } from "next/server";

import { saveCredential } from "@/lib/connectors/oauth/oauth-service";
import {
  clearYandexOAuthCookies,
  exchangeYandexCodeForTokens,
  getYandexRedirectUri,
  readYandexOAuthCookies,
  YANDEX_DISK_CONNECTOR_ID,
} from "@/lib/connectors/yandex-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) {
    const response = NextResponse.redirect(
      new URL(`/settings?error=${encodeURIComponent(oauthError)}`, request.url)
    );
    clearYandexOAuthCookies(response);
    return response;
  }

  const code = request.nextUrl.searchParams.get("code");
  const stateParam = request.nextUrl.searchParams.get("state");
  const cookies = readYandexOAuthCookies(request);

  if (!code || !stateParam) {
    const response = NextResponse.redirect(new URL("/settings?error=no_code", request.url));
    clearYandexOAuthCookies(response);
    return response;
  }

  if (
    !cookies.state ||
    !cookies.codeVerifier ||
    !cookies.workspaceId ||
    cookies.state !== stateParam
  ) {
    const response = NextResponse.redirect(new URL("/settings?error=invalid_state", request.url));
    clearYandexOAuthCookies(response);
    return response;
  }

  const clientId = process.env.YANDEX_CLIENT_ID;
  const clientSecret = process.env.YANDEX_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    const response = NextResponse.redirect(
      new URL("/settings?error=oauth_not_configured", request.url)
    );
    clearYandexOAuthCookies(response);
    return response;
  }

  try {
    const tokens = await exchangeYandexCodeForTokens({
      code,
      codeVerifier: cookies.codeVerifier,
      redirectUri: getYandexRedirectUri(),
      clientId,
      clientSecret,
    });

    let accountEmail: string | undefined;
    try {
      const userResponse = await fetch("https://login.yandex.ru/info?format=json", {
        headers: { Authorization: `OAuth ${tokens.access_token}` },
      });
      if (userResponse.ok) {
        const user = (await userResponse.json()) as { default_email?: string };
        accountEmail = user.default_email;
      }
    } catch {
      // best-effort account label
    }

    await saveCredential({
      workspaceId: cookies.workspaceId,
      connectorId: YANDEX_DISK_CONNECTOR_ID,
      provider: "yandex",
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
      accountEmail,
      accountLabel: accountEmail ? `Yandex Disk (${accountEmail})` : "Yandex Disk",
    });

    const response = NextResponse.redirect(new URL("/settings?yandex_connected=true", request.url));
    clearYandexOAuthCookies(response);
    return response;
  } catch (error) {
    console.error("Yandex OAuth error:", error);
    const response = NextResponse.redirect(new URL("/settings?error=oauth_failed", request.url));
    clearYandexOAuthCookies(response);
    return response;
  }
}
