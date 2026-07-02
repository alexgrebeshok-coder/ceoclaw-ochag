import { fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PublicDemoChat } from "@/components/demo/public-demo-chat";
import { renderWithProviders } from "@/__tests__/utils/render";

describe("PublicDemoChat", () => {
  beforeEach(() => {
    vi.spyOn(window.localStorage, "getItem").mockReturnValue(null);
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("blocks rapid double submit before loading state updates", async () => {
    let resolveFetch: ((value: Response) => void) | undefined;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const { getByPlaceholderText, getAllByRole } = renderWithProviders(<PublicDemoChat />);
    fireEvent.change(getByPlaceholderText(/Спросите о бюджете/), {
      target: { value: "test question" },
    });
    const sendButton = getAllByRole("button").at(-1)!;

    fireEvent.click(sendButton);
    fireEvent.click(sendButton);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch?.(
      new Response(JSON.stringify({ success: true, response: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});
