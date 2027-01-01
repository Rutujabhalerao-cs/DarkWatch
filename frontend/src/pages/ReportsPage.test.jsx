import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReportsPage from "./ReportsPage.jsx";

afterEach(cleanup);

const report = {
  id: "report-1",
  format: "json",
  created_at: "2026-01-01T10:00:00.000Z",
};

const commonProps = {
  reports: [report],
  onGenerate: vi.fn(),
  onView: vi.fn(),
  onDownload: vi.fn(),
};

describe("ReportsPage", () => {
  it("offers only formats supported by the report API", () => {
    render(<ReportsPage {...commonProps} reports={[]} />);

    expect(screen.getByRole("button", { name: "Generate JSON" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Generate CSV" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Generate (PDF|TXT)/ })).toBeNull();
  });

  it("shows report ID, supported type, and generation timestamp", () => {
    const { container } = render(<ReportsPage {...commonProps} />);

    expect(screen.getByText("report-1", { selector: "code" })).toBeTruthy();
    expect(screen.getByText("JSON", { selector: ".filetype-badge" })).toBeTruthy();
    expect(screen.getByText(/Created/)).toBeTruthy();
    expect(container.querySelector("time").getAttribute("datetime")).toBe(report.created_at);
  });

  it("shows report status when the API provides it", () => {
    render(
      <ReportsPage
        {...commonProps}
        reports={[{ ...report, status: "completed" }]}
      />,
    );

    expect(screen.getByText("Status: completed")).toBeTruthy();
  });

  it("opens report details and displays authenticated report content as text", async () => {
    const content = '{"snippet":"<img src=x onerror=alert(1)>"}';
    const onView = vi.fn().mockResolvedValue(content);
    const { container } = render(<ReportsPage {...commonProps} onView={onView} />);

    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    const dialog = await screen.findByRole("dialog", { name: "Report details" });

    expect(onView).toHaveBeenCalledWith(report);
    expect(within(dialog).getByText("report-1", { selector: "code" })).toBeTruthy();
    expect(within(dialog).getByText("Not provided by the report API")).toBeTruthy();
    expect(within(dialog).getByText(content)).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
  });

  it("shows loading, empty, and error states", () => {
    const { rerender } = render(<ReportsPage {...commonProps} reports={[]} loading />);
    expect(screen.getByRole("status").textContent).toContain("Loading report history");
    expect(screen.queryByText("No reports generated")).toBeNull();

    rerender(<ReportsPage {...commonProps} reports={[]} loading={false} />);
    expect(screen.getByText("No reports generated")).toBeTruthy();

    rerender(
      <ReportsPage
        {...commonProps}
        reports={[]}
        loading={false}
        error="Report history is unavailable."
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Report history is unavailable.");
    expect(screen.queryByText("No reports generated")).toBeNull();
  });

  it("displays success after generation and download actions", async () => {
    const onGenerate = vi.fn().mockResolvedValue(report);
    const onDownload = vi.fn().mockResolvedValue(undefined);
    render(
      <ReportsPage
        {...commonProps}
        onGenerate={onGenerate}
        onDownload={onDownload}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Generate JSON" }));
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "JSON report generated successfully.",
    );
    expect(onGenerate).toHaveBeenCalledWith("json");

    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      "JSON report download started.",
    );
    expect(onDownload).toHaveBeenCalledWith(report);
  });

  it("surfaces report download errors", async () => {
    const onDownload = vi.fn().mockRejectedValue(new Error("Report download failed."));
    render(<ReportsPage {...commonProps} onDownload={onDownload} />);

    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Report download failed.",
    );
  });
});
