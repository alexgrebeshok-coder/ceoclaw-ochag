import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ResourceCalendar } from "@/components/resources/resource-calendar";

describe("ResourceCalendar", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows empty state when API responds with non-ok status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ loads: [{ resourceId: "stale" }] }), {
        status: 500,
      })
    );

    const { getByText } = render(<ResourceCalendar projectId="project-1" />);

    await waitFor(() => {
      expect(getByText("No resource assignments for this period")).toBeTruthy();
    });
  });
});
