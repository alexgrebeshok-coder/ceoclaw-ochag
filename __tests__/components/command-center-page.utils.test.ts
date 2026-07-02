import { describe, expect, it, vi } from "vitest";

import { fetchExceptionInbox } from "@/components/command-center/command-center-page.utils";

describe("fetchExceptionInbox", () => {
  it("returns inbox payload when response is ok", async () => {
    const inbox = { items: [], sync: { escalation: { status: "idle" } } };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(inbox), { status: 200 })
    );

    const result = await fetchExceptionInbox(24);

    expect(result).toEqual({ ok: true, inbox });
  });

  it("returns refetch error when response is not ok", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "inbox down" } }), { status: 500 })
    );

    const result = await fetchExceptionInbox(24);

    expect(result).toEqual({ ok: false, message: "inbox down" });
  });
});
