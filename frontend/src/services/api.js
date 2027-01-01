const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:4000/api";

async function request(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const error = new Error(payload.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return null;
  return response.json();
}

const jsonBody = (value) => JSON.stringify(value);

export const api = {
  login: (email, password) =>
    request("/auth/login", { method: "POST", body: jsonBody({ email, password }) }),
  register: (email, password) =>
    request("/auth/register", { method: "POST", body: jsonBody({ email, password }) }),
  stats: (token) => request("/dashboard/stats", { token }),
  keywords: (token) => request("/keywords", { token }),
  addKeyword: (token, value) =>
    request("/keywords", { token, method: "POST", body: jsonBody({ value }) }),
  updateKeyword: (token, id, changes) =>
    request(`/keywords/${encodeURIComponent(id)}`, {
      token,
      method: "PATCH",
      body: jsonBody(changes),
    }),
  deleteKeyword: (token, id) =>
    request(`/keywords/${encodeURIComponent(id)}`, { token, method: "DELETE" }),
  findings: (token) => request("/findings", { token }),
  finding: (token, id) => request(`/findings/${encodeURIComponent(id)}`, { token }),
  simulateScan: (token) =>
    request("/scan/simulate", { token, method: "POST", body: jsonBody({}) }),
  scanStatus: (token, id) =>
    request(`/scan/status/${encodeURIComponent(id)}`, { token }),
  reports: (token) => request("/reports", { token }),
  notifications: (token) => request("/notifications", { token }),
  notificationSettings: (token) => request("/settings/notifications", { token }),
  updateNotificationSettings: (token, enabled) =>
    request("/settings/notifications", {
      token,
      method: "PATCH",
      body: jsonBody({ email_alerts_enabled: enabled }),
    }),
  generateReport: (token, format) =>
    request("/reports/generate", { token, method: "POST", body: jsonBody({ format }) }),
  downloadReport: async (token, id) => {
    const response = await fetch(
      `${API_BASE_URL}/reports/${encodeURIComponent(id)}/download`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || `Download failed (${response.status}).`);
    }
    const extension = response.headers.get("Content-Type")?.toLowerCase().includes("csv")
      ? "csv"
      : "json";
    const safeId = String(id)
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 64) || "report";
    return {
      blob: await response.blob(),
      filename: `darkwatch-report-${safeId}.${extension}`,
    };
  },
};
