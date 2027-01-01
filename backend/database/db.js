const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

function createDatabase(databasePath) {
  const resolvedPath =
    databasePath === ":memory:" ? databasePath : path.resolve(databasePath);
  if (resolvedPath !== ":memory:") {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new Database(resolvedPath);
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS keywords (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      value TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
      created_at TEXT NOT NULL,
      UNIQUE(user_id, value)
    );
    CREATE TABLE IF NOT EXISTS scans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
      sources_checked INTEGER NOT NULL DEFAULT 0,
      matches_found INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      started_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS findings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
      keyword_id TEXT REFERENCES keywords(id) ON DELETE SET NULL,
      keyword TEXT NOT NULL,
      source TEXT NOT NULL,
      detected_at TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
      confidence TEXT NOT NULL,
      snippet TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'resolved')),
      UNIQUE(scan_id, keyword_id, source)
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      format TEXT NOT NULL CHECK (format IN ('json', 'csv')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notification_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email_alerts_enabled INTEGER NOT NULL DEFAULT 1 CHECK (email_alerts_enabled IN (0, 1))
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scan_id TEXT NOT NULL UNIQUE REFERENCES scans(id) ON DELETE CASCADE,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'mocked' CHECK (status = 'mocked'),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_keywords_user ON keywords(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_keywords_user_value_ci
      ON keywords(user_id, value COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_scans_user ON scans(user_id, started_at);
    CREATE INDEX IF NOT EXISTS idx_findings_user ON findings(user_id, detected_at);
    CREATE INDEX IF NOT EXISTS idx_reports_user ON reports(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
  `);
  const findingsSchema = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'findings'")
    .get();
  if (findingsSchema && !findingsSchema.sql.includes("'critical'")) {
    db.transaction(() => {
      db.exec(`
        ALTER TABLE findings RENAME TO findings_before_critical_severity;
        CREATE TABLE findings (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
          keyword_id TEXT REFERENCES keywords(id) ON DELETE SET NULL,
          keyword TEXT NOT NULL,
          source TEXT NOT NULL,
          detected_at TEXT NOT NULL,
          severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
          confidence TEXT NOT NULL,
          snippet TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'resolved')),
          UNIQUE(scan_id, keyword_id, source)
        );
        INSERT INTO findings
          (id, user_id, scan_id, keyword_id, keyword, source, detected_at, severity, confidence, snippet, status)
        SELECT
          id, user_id, scan_id, keyword_id, keyword, source, detected_at, severity, confidence, snippet, status
        FROM findings_before_critical_severity;
        DROP TABLE findings_before_critical_severity;
        CREATE INDEX IF NOT EXISTS idx_findings_user ON findings(user_id, detected_at);
      `);
    })();
  }
  return db;
}

module.exports = { createDatabase };
