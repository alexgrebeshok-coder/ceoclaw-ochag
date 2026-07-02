import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useLatestRequestGate } from "@/lib/hooks/use-latest-request-gate";

describe("useLatestRequestGate", () => {
  it("marks only the newest generation as latest", () => {
    const { result } = renderHook(() => useLatestRequestGate());
    const first = result.current.next();
    const second = result.current.next();

    expect(result.current.isLatest(first)).toBe(false);
    expect(result.current.isLatest(second)).toBe(true);
    expect(result.current.current()).toBe(second);
  });
});
