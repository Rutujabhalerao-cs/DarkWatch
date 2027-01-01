require("dotenv").config();

const path = require("node:path");
const { createDatabase } = require("./database/db");
const { createApp } = require("./app");
const { createRedisQueue } = require("./services/redisQueue");

function validateEnvironment() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be set to at least 32 characters.");
  }
  const port = Number(process.env.PORT || 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid TCP port.");
  }
  return port;
}

async function startServer() {
  const port = validateEnvironment();
  const configuredPath = process.env.DATABASE_PATH || "./database/darkwatch.sqlite3";
  const databasePath = path.isAbsolute(configuredPath)
    ? configuredPath
    : path.resolve(__dirname, configuredPath);
  const db = createDatabase(databasePath);
  let queue;
  try {
    queue = await createRedisQueue(process.env.REDIS_URL);
  } catch (error) {
    db.close();
    throw error;
  }
  const app = createApp(db, queue);
  const server = app.listen(port, () => {
    console.log(`DarkWatch API listening on port ${port} (local mock mode).`);
  });
  queue.consumeResults(db).catch((error) => {
    console.error("Scanner result consumer stopped unexpectedly:", error);
    process.exitCode = 1;
  });

  const shutdown = (signal) => {
    console.log(`${signal} received; closing DarkWatch API.`);
    server.close((error) => {
      queue.close().catch((queueError) => {
        console.error("Failed to close Redis connections cleanly:", queueError);
        process.exitCode = 1;
      }).finally(() => {
        db.close();
      });
      if (error) {
        console.error("Failed to close API server cleanly:", error);
        process.exitCode = 1;
      }
    });
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  return { app, db, server };
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error("Unable to start DarkWatch API:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { startServer, validateEnvironment };
