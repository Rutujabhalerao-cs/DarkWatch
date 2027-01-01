const { randomUUID } = require("node:crypto");

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOURCE_PATTERN = /^mock-source:[A-Za-z0-9_-]{1,100}$/;
const SEVERITIES = new Set(["low", "medium", "high", "critical"]);

function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function cleanSnippet(value) {
  if (typeof value !== "string") {
    throw new Error("Scanner result contains an invalid snippet.");
  }
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .slice(0, 240);
}

function parseResult(input) {
  const result = typeof input === "string" ? JSON.parse(input) : input;
  if (!result || typeof result !== "object" || !isUuid(result.scan_id)) {
    throw new Error("Scanner result has an invalid scan ID.");
  }
  if (!["running", "completed", "failed"].includes(result.status)) {
    throw new Error("Scanner result has an invalid status.");
  }
  if (
    !Number.isInteger(result.sources_checked) ||
    result.sources_checked < 0 ||
    result.sources_checked > 100 ||
    !Number.isInteger(result.matches_found) ||
    result.matches_found < 0 ||
    !Array.isArray(result.findings) ||
    result.findings.length > 5000 ||
    (result.status === "completed" && result.matches_found !== result.findings.length)
  ) {
    throw new Error("Scanner result has invalid counts or findings.");
  }

  const findings = result.findings.map((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      !isUuid(item.id) ||
      !isUuid(item.keyword_id) ||
      typeof item.keyword !== "string" ||
      item.keyword.length > 100 ||
      !SOURCE_PATTERN.test(item.source) ||
      !SEVERITIES.has(item.severity) ||
      item.confidence !== "high" ||
      typeof item.detected_at !== "string" ||
      Number.isNaN(Date.parse(item.detected_at))
    ) {
      throw new Error("Scanner result contains an invalid finding.");
    }
    return {
      id: item.id,
      keyword_id: item.keyword_id,
      keyword: item.keyword,
      source: item.source,
      detected_at: new Date(item.detected_at).toISOString(),
      severity: item.severity,
      confidence: item.confidence,
      snippet: cleanSnippet(item.snippet),
    };
  });
  if (result.status === "failed" && findings.length !== 0) {
    throw new Error("Failed scan results cannot include findings.");
  }
  return { ...result, findings };
}

function applyScanResult(db, input) {
  const result = parseResult(input);
  const scan = db
    .prepare("SELECT id, user_id, status FROM scans WHERE id = ?")
    .get(result.scan_id);
  if (!scan || ["completed", "failed"].includes(scan.status)) {
    return false;
  }

  if (result.status === "running") {
    db.prepare(
      "UPDATE scans SET status = 'running', error = NULL WHERE id = ? AND status = 'queued'",
    ).run(scan.id);
    return true;
  }

  const persist = db.transaction(() => {
    if (result.status === "failed") {
      db.prepare(
        "UPDATE scans SET status = 'failed', sources_checked = 0, matches_found = 0, error = ?, completed_at = ? WHERE id = ?",
      ).run("Local scanner could not complete this task.", new Date().toISOString(), scan.id);
      return;
    }

    const insertFinding = db.prepare(
      `INSERT OR IGNORE INTO findings
       (id, user_id, scan_id, keyword_id, keyword, source, detected_at, severity, confidence, snippet)
       SELECT ?, ?, ?, keywords.id, ?, ?, ?, ?, ?, ?
       FROM keywords
       WHERE keywords.id = ? AND keywords.user_id = ? AND keywords.value = ?`,
    );
    for (const finding of result.findings) {
      const keywordExists = db
        .prepare("SELECT id FROM keywords WHERE id = ? AND user_id = ? AND value = ?")
        .get(finding.keyword_id, scan.user_id, finding.keyword);
      if (!keywordExists) {
        continue;
      }
      insertFinding.run(
        finding.id,
        scan.user_id,
        scan.id,
        finding.keyword,
        finding.source,
        finding.detected_at,
        finding.severity,
        finding.confidence,
        finding.snippet,
        finding.keyword_id,
        scan.user_id,
        finding.keyword,
      );
    }
    const actualMatches = db
      .prepare("SELECT COUNT(*) AS count FROM findings WHERE scan_id = ?")
      .get(scan.id).count;
    db.prepare(
      "UPDATE scans SET status = 'completed', sources_checked = ?, matches_found = ?, error = NULL, completed_at = ? WHERE id = ?",
    ).run(
      result.sources_checked,
      actualMatches,
      result.completed_at && !Number.isNaN(Date.parse(result.completed_at))
        ? new Date(result.completed_at).toISOString()
        : new Date().toISOString(),
      scan.id,
    );
    const alertSetting = db
      .prepare("SELECT email_alerts_enabled FROM notification_settings WHERE user_id = ?")
      .get(scan.user_id);
    if (actualMatches > 0 && alertSetting?.email_alerts_enabled === 1) {
      const user = db.prepare("SELECT email FROM users WHERE id = ?").get(scan.user_id);
      db.prepare(
        `INSERT OR IGNORE INTO notifications
         (id, user_id, scan_id, recipient, subject, body, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'mocked', ?)`,
      ).run(
        randomUUID(),
        scan.user_id,
        scan.id,
        user.email,
        `DarkWatch simulated scan found ${actualMatches} match${actualMatches === 1 ? "" : "es"}`,
        "A local synthetic scan found matches. Review the sanitized findings in DarkWatch. No email was sent.",
        new Date().toISOString(),
      );
    }
  });
  persist();
  return true;
}

module.exports = { applyScanResult, parseResult };

