const redis = require("redis");

const TASK_QUEUE = "scan_tasks";
const RESULT_QUEUE = "scan_findings";
const RESULT_PROCESSING_QUEUE = "scan_findings_processing";

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function createRedisQueue(redisUrl, options = {}) {
  if (!redisUrl) {
    throw new Error("REDIS_URL must be configured.");
  }
  const createClient = options.createClient || redis.createClient;
  const publisher = createClient({ url: redisUrl });
  const consumer = createClient({ url: redisUrl });
  publisher.on("error", (error) => console.error("Redis publisher error:", error.message));
  consumer.on("error", (error) => console.error("Redis consumer error:", error.message));
  await Promise.all([publisher.connect(), consumer.connect()]);

  let running = true;
  async function recoverResults() {
    while (running) {
      const message = await consumer.rPopLPush(RESULT_PROCESSING_QUEUE, RESULT_QUEUE);
      if (message === null) return;
    }
  }

  async function consumeResults(db) {
    await recoverResults();
    while (running) {
      let message;
      try {
        message = await consumer.brPopLPush(RESULT_QUEUE, RESULT_PROCESSING_QUEUE, 5);
      } catch (error) {
        console.error("Unable to read scanner result queue:", error.message);
        await wait(1000);
        continue;
      }
      if (message === null) continue;

      const { applyScanResult, parseResult } = require("./scanResultConsumer");
      let result;
      try {
        result = parseResult(message);
      } catch (error) {
        console.error("Discarding invalid scanner result:", error.message);
        let invalidResult;
        try {
          invalidResult = JSON.parse(message);
        } catch {
          invalidResult = null;
        }
        try {
          if (
            invalidResult &&
            typeof invalidResult.scan_id === "string" &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invalidResult.scan_id)
          ) {
            db.prepare(
              "UPDATE scans SET status = 'failed', error = ?, completed_at = ? WHERE id = ? AND status IN ('queued', 'running')",
            ).run(
              "Scanner returned an invalid result.",
              new Date().toISOString(),
              invalidResult.scan_id,
            );
          }
        } catch (acknowledgmentError) {
          console.error("Unable to mark the related scan as failed:", acknowledgmentError.message);
        }
        try {
          await consumer.lRem(RESULT_PROCESSING_QUEUE, 1, message);
        } catch (acknowledgmentError) {
          console.error("Unable to discard invalid scanner result:", acknowledgmentError.message);
        }
        continue;
      }

      try {
        applyScanResult(db, result);
        await consumer.lRem(RESULT_PROCESSING_QUEUE, 1, message);
      } catch (error) {
        console.error("Unable to persist scanner result:", error.message);
        try {
          await consumer.lPush(RESULT_QUEUE, message);
          await consumer.lRem(RESULT_PROCESSING_QUEUE, 1, message);
        } catch (queueError) {
          console.error("Unable to requeue scanner result:", queueError.message);
        }
        await wait(1000);
      }
    }
  }

  return {
    async enqueueScan(task) {
      await publisher.lPush(TASK_QUEUE, JSON.stringify(task));
    },
    consumeResults,
    async close() {
      running = false;
      await Promise.all([publisher.quit(), consumer.quit()]);
    },
  };
}

module.exports = { createRedisQueue };
