const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { createAuthController } = require("../controllers/authController");
const { createKeywordController } = require("../controllers/keywordController");
const { createScanController } = require("../controllers/scanController");
const { createFindingController } = require("../controllers/findingController");
const { createDashboardController } = require("../controllers/dashboardController");
const { createReportController } = require("../controllers/reportController");
const { createNotificationController } = require("../controllers/notificationController");

function createApiRouter(db, scanQueue) {
  const router = express.Router();
  const auth = createAuthController(db);
  const keywords = createKeywordController(db);
  const scans = createScanController(db, scanQueue);
  const findings = createFindingController(db);
  const dashboard = createDashboardController(db);
  const reports = createReportController(db);
  const notifications = createNotificationController(db);

  router.post("/auth/register", auth.register);
  router.post("/auth/login", auth.login);

  router.use(requireAuth);
  router.get("/dashboard/stats", dashboard.stats);
  router.get("/keywords", keywords.getAll);
  router.post("/keywords", keywords.create);
  router.patch("/keywords/:id", keywords.update);
  router.delete("/keywords/:id", keywords.remove);
  router.post("/scan/simulate", scans.simulate);
  router.get("/scan/status/:id", scans.status);
  router.get("/findings", findings.getAll);
  router.get("/findings/:id", findings.getById);
  router.get("/reports", reports.list);
  router.post("/reports/generate", reports.generate);
  router.get("/reports/:id/download", reports.download);
  router.get("/notifications", notifications.list);
  router.get("/settings/notifications", notifications.getSettings);
  router.patch("/settings/notifications", notifications.updateSettings);

  return router;
}

module.exports = { createApiRouter };
