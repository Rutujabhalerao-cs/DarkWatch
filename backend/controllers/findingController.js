const { idSchema } = require("../services/validation");

function createFindingController(db) {
  const columns =
    "id, keyword, source, detected_at, severity, confidence, snippet, status";

  function getAll(req, res) {
    const findings = db
      .prepare(`SELECT ${columns} FROM findings WHERE user_id = ? ORDER BY detected_at DESC`)
      .all(req.userId);
    return res.json(findings);
  }

  function getById(req, res, next) {
    try {
      const id = idSchema.parse(req.params.id);
      const finding = db
        .prepare(`SELECT ${columns} FROM findings WHERE id = ? AND user_id = ?`)
        .get(id, req.userId);
      if (!finding) return res.status(404).json({ error: "Finding not found." });
      return res.json(finding);
    } catch (error) {
      return next(error);
    }
  }

  return { getAll, getById };
}

module.exports = { createFindingController };
