import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import KeywordsPage from "./KeywordsPage.jsx";
import App from "../App.jsx";
import { api } from "../services/api.js";

vi.mock("../services/api.js", () => ({
  api: {
    login: vi.fn(),
    register: vi.fn(),
    stats: vi.fn(),
    keywords: vi.fn(),
    findings: vi.fn(),
    reports: vi.fn(),
    notifications: vi.fn(),
    notificationSettings: vi.fn(),
    simulateScan: vi.fn(),
    scanStatus: vi.fn(),
    addKeyword: vi.fn(),
    updateKeyword: vi.fn(),
    deleteKeyword: vi.fn(),
    finding: vi.fn(),
    generateReport: vi.fn(),
    downloadReport: vi.fn(),
    updateNotificationSettings: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const keyword = {
  id: "keyword-1",
  value: "Project Phoenix",
  enabled: true,
  created_at: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  api.stats.mockResolvedValue({
    monitored_keywords: 1,
    total_scans: 0,
    total_findings: 0,
    high_priority_findings: 0,
    threat_distribution: [],
    recent_activity: [],
  });
  api.keywords.mockResolvedValue([]);
  api.findings.mockResolvedValue([]);
  api.reports.mockResolvedValue([]);
  api.notifications.mockResolvedValue([]);
  api.notificationSettings.mockResolvedValue({ email_alerts_enabled: true });
});

describe("KeywordsPage", () => {
  it("adds a trimmed keyword and displays success feedback", async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined);
    render(
      <KeywordsPage
        keywords={[]}
        onAdd={onAdd}
        onEdit={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        busy={false}
      />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Keyword" }), {
      target: { value: "  Project Phoenix  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add keyword" }));

    await waitFor(() => {
      expect(onAdd).toHaveBeenCalledWith("Project Phoenix");
      expect(screen.getByRole("status").textContent).toContain("was added to monitoring");
    });
  });

  it("rejects whitespace-only keywords without calling the API action", async () => {
    const onAdd = vi.fn();
    render(
      <KeywordsPage
        keywords={[]}
        onAdd={onAdd}
        onEdit={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        busy={false}
      />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Keyword" }), {
      target: { value: "   " },
    });
    fireEvent.submit(screen.getByRole("textbox", { name: "Keyword" }).closest("form"));

    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("between 1 and 100 characters");
  });

  it("shows loading instead of an empty state while keywords are being fetched", () => {
    render(
      <KeywordsPage
        keywords={[]}
        onAdd={vi.fn()}
        onEdit={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        busy
      />,
    );

    expect(screen.getByRole("status").textContent).toContain("Loading monitored keywords");
    expect(screen.queryByText("No keywords added")).toBeNull();
  });

  it("edits a monitored keyword through the supplied API action", async () => {
    const onEdit = vi.fn().mockResolvedValue(undefined);
    render(
      <KeywordsPage
        keywords={[keyword]}
        onAdd={vi.fn()}
        onEdit={onEdit}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        busy={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit Project Phoenix" }));
    const input = screen.getByRole("textbox", { name: "Edit Project Phoenix" });
    fireEvent.change(input, { target: { value: "Project Orion" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Project Phoenix" }));

    await waitFor(() => {
      expect(onEdit).toHaveBeenCalledWith(keyword, "Project Orion");
    });
    expect(screen.getByText("Project Phoenix")).toBeTruthy();
  });

  it("shows backend errors when keyword creation fails", async () => {
    const onAdd = vi.fn().mockRejectedValue(new Error("This keyword is already being monitored."));
    render(
      <KeywordsPage
        keywords={[]}
        onAdd={onAdd}
        onEdit={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        busy={false}
      />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Keyword" }), {
      target: { value: "Project Phoenix" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add keyword" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "This keyword is already being monitored.",
    );
  });

  it("requires confirmation before deleting a keyword", async () => {
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.keywords.mockResolvedValue([keyword]);
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Keyword manager" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete Project Phoenix" }));

    expect(window.confirm).toHaveBeenCalledWith(
      'Delete monitoring keyword "Project Phoenix"?',
    );
    expect(api.deleteKeyword).not.toHaveBeenCalled();
  });

  it("filters keywords locally", () => {
    render(
      <KeywordsPage
        keywords={[keyword, { ...keyword, id: "keyword-2", value: "Acme Corporation" }]}
        onAdd={vi.fn()}
        onEdit={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        busy={false}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Filter keywords"), {
      target: { value: "acme" },
    });

    expect(screen.getByText("Acme Corporation")).toBeTruthy();
    expect(screen.queryByText("Project Phoenix")).toBeNull();
  });
});
