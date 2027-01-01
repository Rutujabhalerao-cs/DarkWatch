const { randomUUID } = require("node:crypto");
const { idSchema } = require("../services/validation");
const { formatFindings } = require("../services/reportService");

function createReportController(db) {
  function list(req, res) {
    const reports = db
      .prepare(
        "SELECT id, format, created_at FROM reports WHERE user_id = ? ORDER BY created_at DESC",
      )
      .all(req.userId);
    return res.json(reports);
  }

  function generate(req, res, next) {
    const format = (req.body || {}).format;
    if (format !== "json" && format !== "csv") {
      return res.status(400).json({ error: "Format must be json or csv." });
    }
    try {
      const findings = db
        .prepare(
          `SELECT id, keyword, source, detected_at, severity, confidence, snippet, status
           FROM findings WHERE user_id = ? ORDER BY detected_at DESC`,
        )
        .all(req.userId);
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      const content = formatFindings(findings, format);
      db.prepare(
        "INSERT INTO reports (id, user_id, format, content, created_at) VALUES (?, ?, ?, ?, ?)",
      ).run(id, req.userId, format, content, createdAt);
      return res.status(201).json({ id, format, created_at: createdAt, content });
    } catch (error) {
      return next(error);
    }
  }

  function download(req, res, next) {
    try {
      const id = idSchema.parse(req.params.id);
      const report = db
        .prepare("SELECT format, content FROM reports WHERE id = ? AND user_id = ?")
        .get(id, req.userId);
      if (!report) return res.status(404).json({ error: "Report not found." });
      if (report.format === "csv") {
        res.type("text/csv");
        res.attachment(`darkwatch-report-${id}.csv`);
      } else {
        res.type("application/json");
        res.attachment(`darkwatch-report-${id}.json`);
      }
      return res.send(report.content);
    } catch (error) {
      return next(error);
    }
  }

  return { list, generate, download };
}

module.exports = { createReportController };
