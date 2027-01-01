import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./services/api.js", () => ({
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

import App from "./App.jsx";
import { api } from "./services/api.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  api.stats.mockResolvedValue({
    monitored_keywords: 0,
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

async function authenticateAndOpenScanner() {
  api.login.mockResolvedValue({
    token: "test-session-token",
    user: { id: "user-1", email: "analyst@example.test" },
  });
  render(<App />);

  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "analyst@example.test" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "synthetic-password-123" },
  });
  fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
  await screen.findByRole("heading", { name: "Overview" });
  fireEvent.click(screen.getByRole("button", { name: "Scanner" }));
}

async function startQueuedScanWithFakeTimers() {
  const queuedScan = {
    id: "scan-backoff",
    status: "queued",
    sources_checked: 0,
    matches_found: 0,
    started_at: "2026-01-01T10:00:00.000Z",
    completed_at: null,
  };
  let resolveScan;
  api.simulateScan.mockImplementation(
    () => new Promise((resolve) => {
      resolveScan = resolve;
    }),
  );
  vi.useFakeTimers();

  const scanButtons = screen.getAllByRole("button", { name: "Simulate scan" });
  fireEvent.click(scanButtons[scanButtons.length - 1]);
  await act(async () => {
    resolveScan(queuedScan);
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(screen.getByText("Scan queued")).toBeTruthy();
}

describe("App authentication flow", () => {
  it("registers, loads protected data with the returned JWT, and keeps the token in memory", async () => {
    api.register.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.click(
      within(screen.getByRole("tablist")).getByRole("button", { name: "Create account" }),
    );
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Overview" })).toBeTruthy();
      expect(api.stats).toHaveBeenCalledWith("test-session-token");
      expect(api.keywords).toHaveBeenCalledWith("test-session-token");
    });
    expect(api.register).toHaveBeenCalledWith(
      "analyst@example.test",
      "synthetic-password-123",
    );
    expect(localStorage.getItem("token")).toBeNull();
  });

  it("keeps the login page visible and shows API authentication errors", async () => {
    api.login.mockRejectedValue(new Error("Email or password is incorrect."));
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Email or password is incorrect.");
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
  });

  it("loads authenticated findings and fetches finding details on demand", async () => {
    const finding = {
      id: "finding-1",
      keyword: "Acme Corporation",
      source: "mock-source:mock_forum_01",
      detected_at: "2026-01-01T10:00:00.000Z",
      severity: "high",
      confidence: "high",
      snippet: "Synthetic mention of Acme Corporation.",
      status: "new",
    };
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.findings.mockResolvedValue([finding]);
    api.finding.mockResolvedValue(finding);
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Findings" }));

    expect(await screen.findByText("finding-1", { selector: "code" })).toBeTruthy();
    expect(api.findings).toHaveBeenCalledWith("test-session-token");

    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    expect(await screen.findByRole("dialog", { name: "Finding details" })).toBeTruthy();
    expect(api.finding).toHaveBeenCalledWith("test-session-token", "finding-1");
  });

  it("shows a findings API error instead of an empty state", async () => {
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.findings.mockRejectedValue(new Error("Findings endpoint unavailable."));
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Findings" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Findings endpoint unavailable.",
    );
    expect(screen.queryByText("No findings to review")).toBeNull();
  });

  it("triggers a synthetic scan from the dashboard and prevents duplicate submissions", async () => {
    let resolveScan;
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.simulateScan.mockImplementation(
      () => new Promise((resolve) => {
        resolveScan = resolve;
      }),
    );
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Simulate scan" }));

    fireEvent.click(screen.getByRole("button", { name: "Scan in progress" }));
    expect(api.simulateScan).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("Scan in progress…")).toHaveLength(2);

    await act(async () => {
      resolveScan({
        id: "scan-1",
        status: "queued",
        sources_checked: 0,
        matches_found: 0,
        started_at: "2026-01-01T10:00:00.000Z",
        completed_at: null,
      });
    });
    expect(await screen.findByText("Scan queued")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Scan in progress" }));
    expect(api.simulateScan).toHaveBeenCalledTimes(1);
  });

  it("refreshes findings after the scan reaches completed", async () => {
    let findingsCalls = 0;
    const finding = {
      id: "finding-1",
      keyword: "Acme Corporation",
      source: "mock-source:mock_forum_01",
      detected_at: "2026-01-01T10:00:00.000Z",
      severity: "high",
      confidence: "high",
      snippet: "Synthetic mention of Acme Corporation.",
      status: "new",
    };
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.findings.mockImplementation(() => {
      findingsCalls += 1;
      return Promise.resolve(findingsCalls >= 3 ? [finding] : []);
    });
    api.simulateScan.mockResolvedValue({
      id: "scan-1",
      status: "queued",
      sources_checked: 0,
      matches_found: 0,
      started_at: "2026-01-01T10:00:00.000Z",
      completed_at: null,
    });
    api.scanStatus.mockResolvedValue({
      id: "scan-1",
      status: "completed",
      sources_checked: 5,
      matches_found: 1,
      started_at: "2026-01-01T10:00:00.000Z",
      completed_at: "2026-01-01T10:00:01.000Z",
    });
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Simulate scan" }));

    expect(await screen.findByText("Scan queued")).toBeTruthy();
    expect(await screen.findByText("Scan completed", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText("1", { selector: "strong" })).toBeTruthy();
    expect(api.scanStatus).toHaveBeenCalledWith("test-session-token", "scan-1");

    fireEvent.click(screen.getByRole("button", { name: "Findings" }));
    expect(await screen.findByText("finding-1", { selector: "code" })).toBeTruthy();
    expect(findingsCalls).toBeGreaterThanOrEqual(3);
  });

  it("backs off active scan polling up to a 15-second maximum", async () => {
    await authenticateAndOpenScanner();
    api.scanStatus.mockResolvedValue({
      id: "scan-backoff",
      status: "queued",
      sources_checked: 0,
      matches_found: 0,
      started_at: "2026-01-01T10:00:00.000Z",
      completed_at: null,
    });
    await startQueuedScanWithFakeTimers();

    async function advance(milliseconds) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(milliseconds);
      });
    }

    await advance(1500);
    expect(api.scanStatus).toHaveBeenCalledTimes(1);
    await advance(3000);
    expect(api.scanStatus).toHaveBeenCalledTimes(2);
    await advance(6000);
    expect(api.scanStatus).toHaveBeenCalledTimes(3);
    await advance(12000);
    expect(api.scanStatus).toHaveBeenCalledTimes(4);
    await advance(15000);
    expect(api.scanStatus).toHaveBeenCalledTimes(5);
    await advance(15000);
    expect(api.scanStatus).toHaveBeenCalledTimes(6);
  });

  it("stops automatic status polling on HTTP 429 and allows an explicit manual check", async () => {
    await authenticateAndOpenScanner();
    const rateLimitError = Object.assign(
      new Error("Too many API requests. Please try again later."),
      { status: 429 },
    );
    api.scanStatus
      .mockRejectedValueOnce(rateLimitError)
      .mockResolvedValue({
        id: "scan-backoff",
        status: "running",
        sources_checked: 0,
        matches_found: 0,
        started_at: "2026-01-01T10:00:00.000Z",
        completed_at: null,
      });
    await startQueuedScanWithFakeTimers();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(api.scanStatus).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain(
      "Automatic scan status checks stopped",
    );
    expect(screen.getByRole("button", { name: "Check status manually" })).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(api.scanStatus).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Check status manually" }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(api.scanStatus).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(api.scanStatus).toHaveBeenCalledTimes(2);
  });

  it("shows a meaningful error when scan submission fails", async () => {
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.simulateScan.mockRejectedValue(new Error("Scanner queue is temporarily unavailable."));
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Simulate scan" }));

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Scanner queue is temporarily unavailable.",
    );
    expect(api.simulateScan).toHaveBeenCalledTimes(1);
  });

  it("loads authenticated notifications in the Alerts page", async () => {
    const notification = {
      id: "notification-1",
      scan_id: "scan-1",
      recipient: "private@example.test",
      subject: "DarkWatch simulated scan found 1 match",
      body: "Review the sanitized synthetic finding.",
      status: "mocked",
      created_at: "2026-01-01T10:00:00.000Z",
    };
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.notifications.mockResolvedValue([notification]);
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Mock alerts" }));

    expect(await screen.findByText(notification.subject)).toBeTruthy();
    expect(api.notifications).toHaveBeenCalledWith("test-session-token");
  });

  it("shows a notifications API error without presenting an empty state", async () => {
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.notifications.mockRejectedValue(new Error("Notifications are temporarily unavailable."));
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Mock alerts" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Notifications are temporarily unavailable.",
    );
    expect(screen.queryByText("No mock alerts yet")).toBeNull();
  });

  it("loads authenticated report history and opens its content details", async () => {
    const report = {
      id: "report-1",
      format: "json",
      created_at: "2026-01-01T10:00:00.000Z",
    };
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.reports.mockResolvedValue([report]);
    api.downloadReport.mockResolvedValue({
      blob: { text: async () => '{"findings":[]}' },
      filename: "darkwatch-report-report-1.json",
    });
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Reports" }));

    expect(await screen.findByText("report-1", { selector: "code" })).toBeTruthy();
    expect(api.reports).toHaveBeenCalledWith("test-session-token");

    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    expect(await screen.findByText('{"findings":[]}')).toBeTruthy();
    expect(api.downloadReport).toHaveBeenCalledWith("test-session-token", "report-1");
  });

  it("shows report history API errors instead of an empty state", async () => {
    api.login.mockResolvedValue({
      token: "test-session-token",
      user: { id: "user-1", email: "analyst@example.test" },
    });
    api.reports.mockRejectedValue(new Error("Report history is unavailable."));
    render(<App />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form"));
    fireEvent.click(await screen.findByRole("button", { name: "Reports" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Report history is unavailable.",
    );
    expect(screen.queryByText("No reports generated")).toBeNull();
  });
});
