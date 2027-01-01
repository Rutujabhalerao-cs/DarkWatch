process.env.JWT_SECRET = "test-only-secret-with-at-least-32-characters";

const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("../database/db");
const { createRedisQueue } = require("../services/redisQueue");
const { applyScanResult } = require("../services/scanResultConsumer");

class FakeRedis {
  constructor(state) {
    this.state = state;
  }

  on() {
    return this;
  }

  async connect() {}

  async quit() {}

  async lPush(queue, message) {
    this.state.lists[queue] ||= [];
    this.state.lists[queue].unshift(message);
    return this.state.lists[queue].length;
  }

  async rPopLPush(source, destination) {
    this.state.lists[source] ||= [];
    const message = this.state.lists[source].pop();
    if (message === undefined) return null;
    await this.lPush(destination, message);
    return message;
  }

  async brPopLPush(source, destination) {
    return this.rPopLPush(source, destination);
  }

  async lRem(queue, count, message) {
    const values = this.state.lists[queue] || [];
    const index = values.indexOf(message);
    if (index < 0) return 0;
    values.splice(index, 1);
    if (this.state.onAcknowledge) await this.state.onAcknowledge();
    return 1;
  }
}

test("publishes an authorized task and consumes running then completed findings", async () => {
  const db = createDatabase(":memory:");
  const userId = randomUUID();
  const keywordId = randomUUID();
  const scanId = randomUUID();
  const findingId = randomUUID();
  const startedAt = new Date().toISOString();
  db.prepare(
    "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
  ).run(userId, "queue-test@example.test", "not-a-real-password-hash", startedAt);
  db.prepare(
    "INSERT INTO keywords (id, user_id, value, enabled, created_at) VALUES (?, ?, ?, 1, ?)",
  ).run(keywordId, userId, "Acme Corporation", startedAt);
  db.prepare(
    "INSERT INTO scans (id, user_id, status, started_at) VALUES (?, ?, 'queued', ?)",
  ).run(scanId, userId, startedAt);

  const state = { lists: {}, acknowledgements: 0 };
  let queue;
  state.onAcknowledge = async () => {
    state.acknowledgements += 1;
    if (state.acknowledgements === 1) {
      assert.equal(
        db.prepare("SELECT status FROM scans WHERE id = ?").get(scanId).status,
        "running",
      );
    }
    if (state.acknowledgements === 2) await queue.close();
  };
  queue = await createRedisQueue("redis://fake", {
    createClient: () => new FakeRedis(state),
  });
  try {
    const task = {
      scan_id: scanId,
      keywords: [{ id: keywordId, value: "Acme Corporation" }],
    };
    await queue.enqueueScan(task);
    assert.deepEqual(JSON.parse(state.lists.scan_tasks[0]), task);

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
      scan_id: scanId,
      status: "completed",
      sources_checked: 5,
      matches_found: 1,
      findings: [{
        id: findingId,
        scan_id: scanId,
        keyword_id: keywordId,
        keyword: "Acme Corporation",
        source: "mock-source:mock_forum_01",
        detected_at: completedAt,
        severity: "critical",
        confidence: "high",
        snippet: "Synthetic fixture mentions Acme Corporation.",
      }],
      started_at: startedAt,
      completed_at: completedAt,
    };
    const publisher = new FakeRedis(state);
    await publisher.lPush("scan_findings", JSON.stringify(running));
    await publisher.lPush("scan_findings", JSON.stringify(completed));

    await queue.consumeResults(db);

    assert.equal(
      db.prepare("SELECT status FROM scans WHERE id = ?").get(scanId).status,
      "completed",
    );
    assert.equal(
      db.prepare("SELECT severity FROM findings WHERE scan_id = ?").get(scanId).severity,
      "critical",
    );
    assert.equal(applyScanResult(db, completed), false);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM findings").get().count, 1);
    assert.deepEqual(state.lists.scan_findings, []);
    assert.deepEqual(state.lists.scan_findings_processing, []);
  } finally {
    await queue.close();
    db.close();
  }
});
