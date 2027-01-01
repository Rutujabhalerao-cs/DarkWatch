import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import AlertsPage from "./AlertsPage.jsx";

afterEach(cleanup);

const notification = {
  id: "notification-1",
  scan_id: "scan-1",
  recipient: "private@example.test",
  subject: "DarkWatch simulated scan found 1 match",
  body: "Synthetic alert: <b>review the fixture finding</b>.",
  status: "mocked",
  created_at: "2026-01-01T10:00:00.000Z",
};

describe("AlertsPage", () => {
  it("renders available notification details as text without exposing the recipient", () => {
    const { container } = render(
      <AlertsPage notifications={[notification]} loading={false} />,
    );

    expect(screen.getByText(notification.subject)).toBeTruthy();
    expect(screen.getByText(notification.body)).toBeTruthy();
    expect(screen.getByText("Delivery: mocked")).toBeTruthy();
    expect(screen.getByText("Severity not provided")).toBeTruthy();
    expect(screen.getByText("Read status not provided")).toBeTruthy();
    expect(container.querySelector("b")).toBeNull();
    expect(screen.queryByText(notification.recipient)).toBeNull();
    expect(container.querySelector("time").getAttribute("datetime")).toBe(notification.created_at);
    expect(screen.queryByRole("button", { name: /mark as read/i })).toBeNull();
  });

  it("shows loading instead of the empty state while notifications load", () => {
    render(<AlertsPage notifications={[]} loading />);

    expect(screen.getByRole("status").textContent).toContain("Loading simulated alerts");
    expect(screen.queryByText("No mock alerts yet")).toBeNull();
  });

  it("shows the empty state when the API returns no notifications", () => {
    render(<AlertsPage notifications={[]} loading={false} />);

    expect(screen.getByText("No mock alerts yet")).toBeTruthy();
  });

  it("shows API errors instead of a misleading empty state", () => {
    render(
      <AlertsPage
        notifications={[]}
        loading={false}
        error="Notifications are temporarily unavailable."
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "Notifications are temporarily unavailable.",
    );
    expect(screen.queryByText("No mock alerts yet")).toBeNull();
  });
});
