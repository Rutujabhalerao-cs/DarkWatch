const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const redis = require("redis");
const { createDatabase } = require("../database/db");
const { createRedisQueue } = require("../services/redisQueue");

const redisUrl = process.env.TEST_REDIS_URL;
const TASK_QUEUE = "scan_tasks";
const PROCESSING_QUEUE = "scan_tasks_processing";
const RESULT_QUEUE = "scan_findings";
const RESULT_PROCESSING_QUEUE = "scan_findings_processing";

test("real Redis publishes scan tasks and consumes scanner results", {
  skip: !redisUrl,
}, async (t) => {
  const observer = redis.createClient({ url: redisUrl });
  observer.on("error", (error) => console.error("Redis integration test error:", error.message));
  await observer.connect();
  const db = createDatabase(":memory:");
  let queue;
  let consumer;

  t.after(async () => {
    if (queue) await queue.close();
    if (consumer) await consumer.catch(() => {});
    await observer.quit();
    db.close();
  });

  const queueKeys = [
    TASK_QUEUE,
    PROCESSING_QUEUE,
    RESULT_QUEUE,
    RESULT_PROCESSING_QUEUE,
  ];
  for (const key of queueKeys) {
    assert.equal(await observer.lLen(key), 0, `Test Redis list ${key} must start empty.`);
  }

  const userId = randomUUID();
  const scanId = randomUUID();
  const startedAt = new Date().toISOString();
  db.prepare(
    "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
  ).run(userId, "redis-integration@example.test", "test-hash", startedAt);
  db.prepare(
    "INSERT INTO scans (id, user_id, status, started_at) VALUES (?, ?, 'queued', ?)",
  ).run(scanId, userId, startedAt);

  queue = await createRedisQueue(redisUrl);
  consumer = queue.consumeResults(db);
  const task = { scan_id: scanId, keywords: [] };
  await queue.enqueueScan(task);

  const publishedTask = await observer.brPop(TASK_QUEUE, 5);
  assert.ok(publishedTask);
  assert.deepEqual(JSON.parse(publishedTask.element), task);

  const running = {
    scan_id: scanId,
    status: "running",
    sources_checked: 0,
    matches_found: 0,
    findings: [],
    started_at: startedAt,
    completed_at: startedAt,
  };
  const completedAt = new Date().toISOString();
  const completed = {
    ...running,
    status: "completed",
    sources_checked: 5,
    completed_at: completedAt,
  };
  await observer.lPush(RESULT_QUEUE, JSON.stringify(running));
  await observer.lPush(RESULT_QUEUE, JSON.stringify(completed));

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Timed out waiting for result consumption.")),
      5000,
    );
    const poll = () => {
      const status = db.prepare("SELECT status FROM scans WHERE id = ?").get(scanId).status;
      if (status === "completed") {
        clearTimeout(timeout);
        resolve();
      } else {
        setTimeout(poll, 25);
      }
    };
    poll();
  });

  assert.equal(await observer.lLen(RESULT_QUEUE), 0);
  assert.equal(await observer.lLen(RESULT_PROCESSING_QUEUE), 0);
});
