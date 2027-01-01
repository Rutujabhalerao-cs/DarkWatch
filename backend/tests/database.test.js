const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createDatabase } = require("../database/db");

test("database initialization enables foreign keys and creates core tables", (t) => {
  const db = createDatabase(":memory:");
  t.after(() => db.close());

  assert.equal(db.pragma("foreign_keys", { simple: true }), 1);
  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('users', 'keywords', 'scans', 'findings')",
    )
    .all()
    .map((row) => row.name)
    .sort();
  assert.deepEqual(tables, ["findings", "keywords", "scans", "users"]);
});

test("database constraints enforce case-insensitive keyword uniqueness and cascades", (t) => {
  const db = createDatabase(":memory:");
  t.after(() => db.close());

  const userId = randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
  ).run(userId, "database@example.test", "test-hash", createdAt);
  const insertKeyword = db.prepare(
    "INSERT INTO keywords (id, user_id, value, enabled, created_at) VALUES (?, ?, ?, 1, ?)",
  );
  insertKeyword.run(randomUUID(), userId, "Acme Corporation", createdAt);

  assert.throws(
    () => insertKeyword.run(randomUUID(), userId, "acme corporation", createdAt),
    { code: "SQLITE_CONSTRAINT_UNIQUE" },
  );

  db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM keywords WHERE user_id = ?").get(userId).count,
    0,
  );
});
