function createDashboardController(db) {
  function stats(req, res) {
    const keywordCount = db
      .prepare("SELECT COUNT(*) AS count FROM keywords WHERE user_id = ? AND enabled = 1")
      .get(req.userId).count;
    const scanCount = db
      .prepare("SELECT COUNT(*) AS count FROM scans WHERE user_id = ?")
      .get(req.userId).count;
    const findingCount = db
      .prepare("SELECT COUNT(*) AS count FROM findings WHERE user_id = ?")
      .get(req.userId).count;
    const highPriorityCount = db
      .prepare("SELECT COUNT(*) AS count FROM findings WHERE user_id = ? AND severity = 'high'")
      .get(req.userId).count;
    const distribution = db
      .prepare(
        "SELECT severity, COUNT(*) AS count FROM findings WHERE user_id = ? GROUP BY severity",
      )
      .all(req.userId);
    const recentActivity = db
      .prepare(
        `SELECT id, keyword, source, detected_at, severity, status
         FROM findings WHERE user_id = ? ORDER BY detected_at DESC LIMIT 5`,
      )
      .all(req.userId);
    return res.json({
      monitored_keywords: keywordCount,
      total_scans: scanCount,
      total_findings: findingCount,
      high_priority_findings: highPriorityCount,
      threat_distribution: distribution,
      recent_activity: recentActivity,
    });
  }

  return { stats };
}

module.exports = { createDashboardController };
