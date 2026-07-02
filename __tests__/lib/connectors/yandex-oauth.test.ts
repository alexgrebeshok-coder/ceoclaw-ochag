import { describe, expect, it } from "vitest";

import {
  buildYandexAuthorizeUrl,
  generateCodeChallenge,
  generateCodeVerifier,
  generateOAuthState,
  YANDEX_OAUTH_SCOPES,
} from "@/lib/connectors/yandex-oauth";

describe("yandex oauth helpers", () => {
  it("generates stable PKCE challenge from verifier", () => {
    const verifier = generateCodeVerifier();
    expect(verifier.length).toBeGreaterThan(20);
    expect(generateCodeChallenge(verifier)).toBe(generateCodeChallenge(verifier));
  });

  it("builds authorize URL with state and PKCE params", () => {
    const url = new URL(
      buildYandexAuthorizeUrl({
        state: "state-123",
        codeChallenge: "challenge-456",
        redirectUri: "http://localhost:3000/api/auth/yandex/callback",
        clientId: "test-client",
      })
    );

    expect(url.hostname).toBe("oauth.yandex.com");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("test-client");
    expect(url.searchParams.get("state")).toBe("state-123");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-456");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")).toBe(YANDEX_OAUTH_SCOPES);
  });

  it("generates unique OAuth state values", () => {
    const first = generateOAuthState();
    const second = generateOAuthState();
    expect(first).not.toBe(second);
  });
});
