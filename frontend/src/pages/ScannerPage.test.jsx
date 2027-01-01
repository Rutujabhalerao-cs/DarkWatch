import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ScannerPage from "./ScannerPage.jsx";

afterEach(cleanup);

describe("ScannerPage", () => {
  it.each([
    ["queued", "Scan queued"],
    ["running", "Scan running"],
    ["completed", "Scan completed"],
    ["failed", "Scan failed"],
  ])("displays the %s status and result count", (status, label) => {
    render(
      <ScannerPage
        onScan={vi.fn()}
        lastScan={{
          id: "scan-1",
          status,
          sources_checked: status === "completed" ? 5 : 0,
          matches_found: status === "completed" ? 3 : 0,
          started_at: "2026-01-01T10:00:00.000Z",
          completed_at: status === "completed" ? "2026-01-01T10:00:01.000Z" : null,
          error: status === "failed" ? "Local scan processing failed." : null,
        }}
        scanning={status === "queued" || status === "running"}
      />,
    );

    expect(screen.getByText(label)).toBeTruthy();
    const matchesMetric = screen.getByText("Matches found");
    expect(matchesMetric.parentElement.querySelector("strong").textContent).toBe(
      status === "completed" ? "3" : "0",
    );
    if (status === "failed") {
      expect(screen.getByText("Local scan processing failed.")).toBeTruthy();
    }
  });

  it("disables scan submission and shows progress while a scan is active", () => {
    const { container } = render(
      <ScannerPage
        onScan={vi.fn()}
        lastScan={{ id: "scan-1", status: "running" }}
        scanning
      />,
    );

    expect(screen.getByRole("button", { name: "Scan in progress…" }).disabled).toBe(true);
    expect(container.querySelector(".scan-progress")).toBeTruthy();
  });
});
