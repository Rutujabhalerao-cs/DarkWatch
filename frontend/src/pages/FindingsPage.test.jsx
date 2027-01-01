import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import FindingsPage from "./FindingsPage.jsx";

afterEach(cleanup);

const findings = [
  {
    id: "finding-1",
    keyword: "Acme Corporation",
    source: "mock-source:mock_forum_01",
    detected_at: "2026-01-01T10:00:00.000Z",
    severity: "high",
    confidence: "high",
    snippet: "Synthetic mention of Acme Corporation.",
    status: "new",
  },
  {
    id: "finding-2",
    keyword: "Project Phoenix",
    source: "mock-source:mock_paste_01",
    detected_at: "2026-01-02T10:00:00.000Z",
    severity: "low",
    confidence: "medium",
    snippet: "Fictional note about Project Phoenix.",
    status: "reviewed",
  },
  {
    id: "finding-3",
    keyword: "Northwind Systems",
    source: "mock-source:mock_forum_02",
    detected_at: "2026-01-03T10:00:00.000Z",
    severity: "critical",
    confidence: "high",
    snippet: "Synthetic fixture entry.",
    status: "new",
  },
];

const commonProps = {
  findings,
  onOpenFinding: vi.fn(),
  selectedFinding: null,
  detailLoading: false,
  onCloseFinding: vi.fn(),
};

describe("FindingsPage", () => {
  it("searches by keyword and filters by severity", () => {
    render(<FindingsPage {...commonProps} />);

    fireEvent.change(screen.getByRole("textbox", { name: "Search by keyword" }), {
      target: { value: "acme" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Filter by severity" }), {
      target: { value: "high" },
    });

    expect(screen.getByText("Acme Corporation")).toBeTruthy();
    expect(screen.getByText("high risk")).toBeTruthy();
    expect(screen.queryByText("Project Phoenix")).toBeNull();
    expect(screen.getByText(/Mock fixture · Mock Forum 01/)).toBeTruthy();
    expect(screen.getByText("finding-1", { selector: "code" })).toBeTruthy();
    expect(screen.getByText("Confidence: high")).toBeTruthy();
  });

  it("sorts findings newest-first and oldest-first", () => {
    const { container } = render(<FindingsPage {...commonProps} />);
    const getIds = () =>
      [...container.querySelectorAll(".finding-id code")].map((element) => element.textContent);

    expect(getIds()).toEqual(["finding-3", "finding-2", "finding-1"]);
    fireEvent.change(screen.getByRole("combobox", { name: "Sort findings" }), {
      target: { value: "oldest" },
    });
    expect(getIds()).toEqual(["finding-1", "finding-2", "finding-3"]);
  });

  it("shows loading, empty, and error states without confusing them", () => {
    const { rerender } = render(<FindingsPage {...commonProps} findings={[]} loading />);
    expect(screen.getByRole("status").textContent).toContain("Loading findings");
    expect(screen.queryByText("No findings to review")).toBeNull();

    rerender(<FindingsPage {...commonProps} findings={[]} loading={false} />);
    expect(screen.getByText("No findings to review")).toBeTruthy();

    rerender(
      <FindingsPage
        {...commonProps}
        findings={[]}
        loading={false}
        error="Findings endpoint unavailable."
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Findings endpoint unavailable.");
    expect(screen.queryByText("No findings to review")).toBeNull();
  });

  it("displays the latest scan status when the existing scan API has provided one", () => {
    render(
      <FindingsPage
        {...commonProps}
        latestScan={{ status: "running", matches_found: 2 }}
      />,
    );

    expect(screen.getByRole("status").textContent).toContain("Latest scan");
    expect(screen.getByRole("status").textContent).toContain("2 matches");
  });

  it("renders the selected finding detail panel and sanitizes snippet markup", () => {
    const onOpenFinding = vi.fn();
    const unsafeFinding = {
      ...findings[0],
      snippet: 'Synthetic <img src=x onerror="alert(1)"> finding <script>alert(2)</script>',
    };
    const { container, rerender } = render(
      <FindingsPage {...commonProps} onOpenFinding={onOpenFinding} />,
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Sort findings" }), {
      target: { value: "oldest" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "View details" })[0]);
    expect(onOpenFinding).toHaveBeenCalledWith(findings[0]);

    rerender(
      <FindingsPage
        {...commonProps}
        selectedFinding={unsafeFinding}
        onOpenFinding={onOpenFinding}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Finding details" });
    expect(within(dialog).getByText("Mock fixture · Mock Forum 01")).toBeTruthy();
    expect(within(dialog).getByText("finding-1", { selector: "code" })).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(within(dialog).getByText(/Synthetic.*finding/)).toBeTruthy();
  });
});
