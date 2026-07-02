import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MemoryProvider, useMemory } from "@/contexts/memory-context";

describe("MemoryProvider", () => {
  it("keeps a stable context value between rerenders", () => {
    const { result, rerender } = renderHook(() => useMemory(), {
      wrapper: MemoryProvider,
    });

    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
