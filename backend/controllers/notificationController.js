function createNotificationController(db) {
  function list(req, res) {
    const notifications = db
      .prepare(
        `SELECT id, scan_id, recipient, subject, body, status, created_at
         FROM notifications WHERE user_id = ? ORDER BY created_at DESC`,
      )
      .all(req.userId);
    return res.json(notifications);
  }

  function getSettings(req, res) {
    const settings = db
      .prepare("SELECT email_alerts_enabled FROM notification_settings WHERE user_id = ?")
      .get(req.userId);
    return res.json({ email_alerts_enabled: settings ? Boolean(settings.email_alerts_enabled) : true });
  }

  function updateSettings(req, res) {
    const enabled = (req.body || {}).email_alerts_enabled;
    if (typeof enabled !== "boolean") {
      return res.status(400).json({ error: "email_alerts_enabled must be a boolean." });
    }
    db.prepare(
      `INSERT INTO notification_settings (user_id, email_alerts_enabled)
       VALUES (?, ?)
       ON CONFLICT(user_id) DO UPDATE SET email_alerts_enabled = excluded.email_alerts_enabled`,
    ).run(req.userId, enabled ? 1 : 0);
    return res.json({ email_alerts_enabled: enabled });
  }

  return { list, getSettings, updateSettings };
}

module.exports = { createNotificationController };
