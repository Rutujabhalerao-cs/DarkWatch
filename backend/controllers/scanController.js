const { randomUUID } = require("node:crypto");
const { idSchema } = require("../services/validation");

function createScanController(db, scanQueue) {
  async function simulate(req, res, next) {
    const startedAt = new Date().toISOString();
    const scanId = randomUUID();
    try {
      const keywords = db
        .prepare("SELECT id, value FROM keywords WHERE user_id = ? AND enabled = 1")
        .all(req.userId)
        .map((keyword) => ({ id: keyword.id, value: keyword.value }));
      db.prepare(
        "INSERT INTO scans (id, user_id, status, sources_checked, matches_found, started_at) VALUES (?, ?, 'queued', 0, 0, ?)",
      ).run(scanId, req.userId, startedAt);
      try {
        await scanQueue.enqueueScan({ scan_id: scanId, keywords });
      } catch (queueError) {
        db.prepare(
          "UPDATE scans SET status = 'failed', error = ?, completed_at = ? WHERE id = ? AND user_id = ?",
        ).run("Scanner queue is unavailable.", new Date().toISOString(), scanId, req.userId);
        console.error("Unable to enqueue local scan:", queueError);
        return res.status(503).json({ error: "Scanner queue is temporarily unavailable." });
      }
      return res.status(202).json({
        id: scanId,
        status: "queued",
        sources_checked: 0,
        matches_found: 0,
        started_at: startedAt,
        completed_at: null,
        mode: "local-mock",
      });
    } catch (error) {
      return next(error);
    }
  }

  function status(req, res, next) {
    try {
      const id = idSchema.parse(req.params.id);
      const scan = db
        .prepare(
          "SELECT id, status, sources_checked, matches_found, error, started_at, completed_at FROM scans WHERE id = ? AND user_id = ?",
        )
        .get(id, req.userId);
      if (!scan) return res.status(404).json({ error: "Scan not found." });
      return res.json(scan);
    } catch (error) {
      return next(error);
    }
  }

  return { simulate, status };
}

module.exports = { createScanController };
