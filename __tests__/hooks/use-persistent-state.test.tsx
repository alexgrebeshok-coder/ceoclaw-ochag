import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePersistentState } from "@/hooks/use-persistent-state";

function installMemoryLocalStorage() {
  const store = new Map<string, string>();

  vi.spyOn(window.localStorage, "getItem").mockImplementation((key) => store.get(key) ?? null);
  vi.spyOn(window.localStorage, "setItem").mockImplementation((key, value) => {
    store.set(key, value);
  });
  vi.spyOn(window.localStorage, "removeItem").mockImplementation((key) => {
    store.delete(key);
  });
  vi.spyOn(window.localStorage, "clear").mockImplementation(() => {
    store.clear();
  });

  return store;
}

describe("usePersistentState", () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("applies functional updates from the latest state", () => {
    const { result } = renderHook(() => usePersistentState<number>("counter", 0));

    act(() => {
      result.current[1]((prev) => prev + 1);
      result.current[1]((prev) => prev + 1);
    });

    expect(result.current[0]).toBe(2);
    expect(JSON.parse(localStorage.getItem("counter") ?? "null")).toBe(2);
  });

  it("persists direct value updates", () => {
    const { result } = renderHook(() =>
      usePersistentState<string>("label", "initial")
    );

    act(() => {
      result.current[1]("updated");
    });

    expect(result.current[0]).toBe("updated");
    expect(localStorage.getItem("label")).toBe(JSON.stringify("updated"));
  });
});
