/**
 * Yandex OAuth helpers — PKCE, state, httpOnly cookie binding.
 */

import { createHash, randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

import { parseJsonValue } from "@/lib/client/parse-api-response";
import { yandexTokenResponseSchema } from "@/lib/validators/client-api-responses";

export const YANDEX_DISK_CONNECTOR_ID = "yandex-disk";
export const YANDEX_OAUTH_SCOPES =
  "cloud_api:disk.app_folder cloud_api:disk.info login:info login:email";

export const YANDEX_OAUTH_COOKIE = {
  state: "yandex_oauth_state",
  verifier: "yandex_oauth_verifier",
  workspaceId: "yandex_oauth_workspace",
} as const;

const OAUTH_COOKIE_MAX_AGE = 600;

export function generateOAuthState(): string {
  return randomBytes(24).toString("base64url");
}

export function generateCodeVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export function generateCodeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function getYandexRedirectUri(): string {
  const configured = process.env.YANDEX_REDIRECT_URI?.trim();
  if (configured) return configured;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${appUrl.replace(/\/$/, "")}/api/auth/yandex/callback`;
}

function cookieBaseOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: OAUTH_COOKIE_MAX_AGE,
  };
}

export function setYandexOAuthCookies(
  response: NextResponse,
  values: { state: string; codeVerifier: string; workspaceId: string }
) {
  const options = cookieBaseOptions();
  response.cookies.set(YANDEX_OAUTH_COOKIE.state, values.state, options);
  response.cookies.set(YANDEX_OAUTH_COOKIE.verifier, values.codeVerifier, options);
  response.cookies.set(YANDEX_OAUTH_COOKIE.workspaceId, values.workspaceId, options);
}

export function clearYandexOAuthCookies(response: NextResponse) {
  for (const name of Object.values(YANDEX_OAUTH_COOKIE)) {
    response.cookies.set(name, "", { ...cookieBaseOptions(), maxAge: 0 });
  }
}

export function readYandexOAuthCookies(request: NextRequest) {
  return {
    state: request.cookies.get(YANDEX_OAUTH_COOKIE.state)?.value ?? null,
    codeVerifier: request.cookies.get(YANDEX_OAUTH_COOKIE.verifier)?.value ?? null,
    workspaceId: request.cookies.get(YANDEX_OAUTH_COOKIE.workspaceId)?.value ?? null,
  };
}

export function buildYandexAuthorizeUrl(params: {
  state: string;
  codeChallenge: string;
  redirectUri: string;
  clientId: string;
}): string {
  const authUrl = new URL("https://oauth.yandex.com/authorize");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", params.clientId);
  authUrl.searchParams.set("redirect_uri", params.redirectUri);
  authUrl.searchParams.set("scope", YANDEX_OAUTH_SCOPES);
  authUrl.searchParams.set("state", params.state);
  authUrl.searchParams.set("code_challenge", params.codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  return authUrl.toString();
}

export interface YandexTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
}

export async function exchangeYandexCodeForTokens(opts: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}): Promise<YandexTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: opts.code,
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    redirect_uri: opts.redirectUri,
    code_verifier: opts.codeVerifier,
  });

  const response = await fetch("https://oauth.yandex.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Yandex token exchange failed (${response.status}): ${text.slice(0, 200)}`);
  }

  const raw: unknown = await response.json();
  return parseJsonValue(raw, yandexTokenResponseSchema, {
    invalidShapeMessage: "Invalid Yandex token response.",
  });
}
