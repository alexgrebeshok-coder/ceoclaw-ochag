import { afterEach, describe, expect, it, vi } from "vitest";

describe("access-profile — production fake role", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("production: игнорирует NEXT_PUBLIC_CEOCLAW_FAKE_ROLE", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_CEOCLAW_FAKE_ROLE", "EXEC");
    vi.resetModules();
    const { buildAccessProfile } = await import("@/lib/auth/access-profile");
    const profile = buildAccessProfile({ role: undefined });
    expect(profile.role).toBe("PM");
  });

  it("development: CEOCLAW_FAKE_ROLE применяется", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("CEOCLAW_FAKE_ROLE", "EXEC");
    vi.resetModules();
    const { buildAccessProfile } = await import("@/lib/auth/access-profile");
    const profile = buildAccessProfile({ role: undefined });
    expect(profile.role).toBe("EXEC");
  });
});
