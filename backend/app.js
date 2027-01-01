const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { createApiRouter } = require("./routes");
const { notFound, errorHandler } = require("./middleware/errors");

function createApp(db, scanQueue) {
  const app = express();
  const allowedOrigin = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
  app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigin,
      methods: ["GET", "POST", "PATCH", "DELETE"],
      allowedHeaders: ["Content-Type", "Authorization"],
    }),
  );
  app.use(express.json({ limit: "16kb", strict: true }));
  app.use(
    "/api",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 120,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many API requests. Please try again later." },
    }),
  );
  app.use(
    "/api/auth",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 10,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many authentication attempts. Please try again later." },
    }),
  );
  app.get("/health", (req, res) => res.json({ status: "ok" }));
  app.use("/api", createApiRouter(db, scanQueue));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
