import { describe, expect, it } from "vitest";

import { clearAbortControllerIfCurrent } from "@/lib/ai/abort-controller-guard";

describe("clearAbortControllerIfCurrent", () => {
  it("clears ref when controller is still current", () => {
    const controller = new AbortController();
    const ref = { current: controller };

    clearAbortControllerIfCurrent(ref, controller);

    expect(ref.current).toBeNull();
  });

  it("keeps ref when a newer run replaced the controller", () => {
    const staleController = new AbortController();
    const activeController = new AbortController();
    const ref = { current: activeController };

    clearAbortControllerIfCurrent(ref, staleController);

    expect(ref.current).toBe(activeController);
  });
});
