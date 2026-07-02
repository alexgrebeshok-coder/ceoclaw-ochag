import { afterEach, describe, expect, it } from "vitest";

import { streamClientErrorMessage } from "@/lib/ai/stream-error-message";

describe("streamClientErrorMessage", () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it("returns generic message in production", () => {
    process.env.NODE_ENV = "production";

    expect(streamClientErrorMessage(new Error("secret db host"))).toBe(
      "An unexpected error occurred. Please try again later."
    );
  });

  it("returns detailed message in development", () => {
    process.env.NODE_ENV = "development";

    expect(streamClientErrorMessage(new Error("provider timeout"))).toBe(
      "provider timeout"
    );
  });
});
