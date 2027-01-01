import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API client", () => {
  it("sends registration and login credentials only to the auth endpoints", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ token: "test-token", user: { id: "user-1" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await api.register("analyst@example.test", "synthetic-password-123");
    await api.login("analyst@example.test", "synthetic-password-123");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/api\/auth\/register$/),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          email: "analyst@example.test",
          password: "synthetic-password-123",
        }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/\/api\/auth\/login$/),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("uses the JWT for private finding requests, including the detail endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: "finding/id", severity: "high" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await api.finding("test-token", "finding/id");

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/findings\/finding%2Fid$/);
    expect(options.headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("retrieves the user's findings from the authenticated list endpoint", async () => {
    const findings = [{ id: "finding-1", keyword: "Synthetic fixture" }];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => findings,
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.findings("test-token")).resolves.toEqual(findings);

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/findings$/);
    expect(options.headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("submits a scan request to the authenticated simulation endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ id: "scan-1", status: "queued" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.simulateScan("test-token")).resolves.toEqual({
      id: "scan-1",
      status: "queued",
    });

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/scan\/simulate$/);
    expect(options.method).toBe("POST");
    expect(options.headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("retrieves notifications from the authenticated notifications endpoint", async () => {
    const notifications = [{ id: "notification-1", status: "mocked" }];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => notifications,
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.notifications("test-token")).resolves.toEqual(notifications);

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/notifications$/);
    expect(options.headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("retrieves report history from the authenticated reports endpoint", async () => {
    const reports = [{ id: "report-1", format: "json", created_at: "2026-01-01T10:00:00.000Z" }];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => reports,
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.reports("test-token")).resolves.toEqual(reports);

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/reports$/);
    expect(options.headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("downloads reports with authentication and a safe format-derived filename", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        "Content-Type": "text/csv",
        "Content-Disposition": 'attachment; filename="../../private.csv"',
      }),
      blob: async () => new Blob(["id,keyword"]),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await api.downloadReport("test-token", "../../report");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/reports\/\.\.%2F\.\.%2Freport\/download$/),
      { headers: { Authorization: "Bearer test-token" } },
    );
    expect(result.filename).toBe("darkwatch-report-report.csv");
  });

  it("surfaces API errors without substituting a success-shaped response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: "Authentication required." }),
    }));

    await expect(api.stats("expired-token")).rejects.toThrow("Authentication required.");
  });

  it("preserves the HTTP status code for rate-limit handling", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: "Too many API requests. Please try again later." }),
    }));

    await expect(api.scanStatus("test-token", "scan-1")).rejects.toMatchObject({
      message: "Too many API requests. Please try again later.",
      status: 429,
    });
  });
});
