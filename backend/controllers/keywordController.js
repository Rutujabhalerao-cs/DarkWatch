const { randomUUID } = require("node:crypto");
const { idSchema, keywordSchema } = require("../services/validation");

const MAX_MONITORED_KEYWORDS = 100;

function createKeywordController(db) {
  const list = db.prepare(
    "SELECT id, value, enabled, created_at FROM keywords WHERE user_id = ? ORDER BY created_at DESC",
  );
  const find = db.prepare(
    "SELECT id, value, enabled FROM keywords WHERE id = ? AND user_id = ?",
  );
  const count = db.prepare("SELECT COUNT(*) AS count FROM keywords WHERE user_id = ?");

  function getAll(req, res) {
    return res.json(
      list.all(req.userId).map((keyword) => ({
        ...keyword,
        enabled: Boolean(keyword.enabled),
      })),
    );
  }

  function create(req, res, next) {
    try {
      const value = keywordSchema.parse((req.body || {}).value);
      if (count.get(req.userId).count >= MAX_MONITORED_KEYWORDS) {
        return res.status(400).json({ error: "A workspace can monitor up to 100 keywords." });
      }
      const id = randomUUID();
      db.prepare(
        "INSERT INTO keywords (id, user_id, value, enabled, created_at) VALUES (?, ?, ?, 1, ?)",
      ).run(id, req.userId, value, new Date().toISOString());
      return res.status(201).json({
        id,
        value,
        enabled: true,
        created_at: new Date().toISOString(),
      });
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "This keyword is already being monitored." });
      }
      return next(error);
    }
  }

  function update(req, res, next) {
    try {
      const id = idSchema.parse(req.params.id);
      const body = req.body || {};
      if (typeof body !== "object" || Array.isArray(body)) {
        return res.status(400).json({ error: "A keyword update must be an object." });
      }
      if (Object.keys(body).some((field) => !["enabled", "value"].includes(field))) {
        return res.status(400).json({ error: "The keyword update contains unsupported fields." });
      }

      const hasEnabled = Object.hasOwn(body, "enabled");
      const hasValue = Object.hasOwn(body, "value");
      if (!hasEnabled && !hasValue) {
        return res.status(400).json({ error: "Provide a keyword value or enabled state." });
      }
      if (hasEnabled && typeof body.enabled !== "boolean") {
        return res.status(400).json({ error: "The enabled field must be a boolean." });
      }

      const existing = find.get(id, req.userId);
      if (!existing) {
        return res.status(404).json({ error: "Keyword not found." });
      }
      const value = hasValue ? keywordSchema.parse(body.value) : existing.value;
      const enabled = hasEnabled ? body.enabled : Boolean(existing.enabled);
      try {
        db.prepare(
          "UPDATE keywords SET value = ?, enabled = ? WHERE id = ? AND user_id = ?",
        ).run(value, enabled ? 1 : 0, id, req.userId);
      } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
          return res.status(409).json({ error: "This keyword is already being monitored." });
        }
        throw error;
      }
      return res.json({ id, value, enabled });
    } catch (error) {
      return next(error);
    }
  }

  function remove(req, res, next) {
    try {
      const id = idSchema.parse(req.params.id);
      const result = db
        .prepare("DELETE FROM keywords WHERE id = ? AND user_id = ?")
        .run(id, req.userId);
      if (result.changes === 0) {
        return res.status(404).json({ error: "Keyword not found." });
      }
      return res.status(204).end();
    } catch (error) {
      return next(error);
    }
  }

  return { getAll, create, update, remove };
}

module.exports = { createKeywordController };
