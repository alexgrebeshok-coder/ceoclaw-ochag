import { describe, expect, it } from "vitest";

import {
  shouldApplyRemotePreferences,
  shouldCommitPersistedPreferences,
} from "@/lib/preferences/sync-guard";

describe("preferences sync guard", () => {
  it("applies remote preferences only when local version is unchanged", () => {
    expect(shouldApplyRemotePreferences(0, 0)).toBe(true);
    expect(shouldApplyRemotePreferences(1, 0)).toBe(false);
  });

  it("commits persisted preferences only for the latest local version", () => {
    expect(shouldCommitPersistedPreferences(2, 2)).toBe(true);
    expect(shouldCommitPersistedPreferences(2, 3)).toBe(false);
  });
});
