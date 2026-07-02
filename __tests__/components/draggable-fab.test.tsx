import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DraggableFAB } from "@/components/chat/draggable-fab";

function installMemoryLocalStorage() {
  const store = new Map<string, string>();

  vi.spyOn(window.localStorage, "getItem").mockImplementation((key) => store.get(key) ?? null);
  vi.spyOn(window.localStorage, "setItem").mockImplementation((key, value) => {
    store.set(key, value);
  });

  return store;
}

describe("DraggableFAB", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installMemoryLocalStorage();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 800 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps drag listeners stable while position updates", () => {
    const addListenerSpy = vi.spyOn(window, "addEventListener");
    const { container } = render(<DraggableFAB storageKey="fab-test-position" />);
    const root = container.firstElementChild as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 100, clientY: 100 });

    act(() => {
      vi.advanceTimersByTime(200);
    });

    const mouseMoveSubscriptions = addListenerSpy.mock.calls.filter(
      ([eventName]) => eventName === "mousemove"
    ).length;

    fireEvent.mouseMove(window, { clientX: 140, clientY: 120 });
    fireEvent.mouseMove(window, { clientX: 180, clientY: 140 });

    const mouseMoveSubscriptionsAfterMoves = addListenerSpy.mock.calls.filter(
      ([eventName]) => eventName === "mousemove"
    ).length;

    expect(mouseMoveSubscriptionsAfterMoves).toBe(mouseMoveSubscriptions);
  });

  it("persists the latest drag position on mouseup", () => {
    const store = installMemoryLocalStorage();
    const { container } = render(<DraggableFAB storageKey="fab-test-save" />);
    const root = container.firstElementChild as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 100, clientY: 100 });

    act(() => {
      vi.advanceTimersByTime(200);
    });

    fireEvent.mouseMove(window, { clientX: 200, clientY: 150 });
    fireEvent.mouseUp(window);

    const saved = JSON.parse(store.get("fab-test-save") ?? "{}");
    expect(saved).toEqual({ x: 124, y: 74 });
    expect(saved).not.toEqual({ x: 24, y: 24 });
  });
});
