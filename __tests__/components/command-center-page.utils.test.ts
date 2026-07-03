import { describe, expect, it, vi } from "vitest";

import { fetchExceptionInbox } from "@/components/command-center/command-center-page.utils";

describe("fetchExceptionInbox", () => {
  it("returns inbox payload when response is ok", async () => {
    const inbox = {
      syncedAt: null,
      summary: {
        total: 0,
        open: 0,
        acknowledged: 0,
        resolved: 0,
        critical: 0,
        high: 0,
        assigned: 0,
        unassigned: 0,
        escalations: 0,
        reconciliation: 0,
      },
      items: [],
      sync: {
        escalations: null,
        reconciliation: null,
      },
    };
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
