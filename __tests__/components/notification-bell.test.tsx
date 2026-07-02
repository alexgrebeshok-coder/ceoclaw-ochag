import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NotificationBell } from "@/components/notifications/notification-bell";

describe("NotificationBell", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ignores non-ok notification responses", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "boom" }), { status: 500 })
    );

    render(<NotificationBell />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/notifications?userId=default");
  });

  it("loads notifications when API responds ok", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          notifications: [
            {
              id: "n1",
              type: "task_assigned",
              title: "Task",
              message: "Assigned",
              read: false,
              createdAt: new Date().toISOString(),
            },
          ],
          unreadCount: 1,
        }),
        { status: 200 }
      )
    );

    const { getByLabelText } = render(<NotificationBell />);

    await waitFor(() => {
      expect(getByLabelText("Уведомления (1 непрочитанных)")).toBeInTheDocument();
    });
  });
});
