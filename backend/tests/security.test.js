process.env.JWT_SECRET = "test-only-secret-with-at-least-32-characters";
process.env.TRUST_PROXY = "0";
process.env.FRONTEND_ORIGIN = "http://frontend.example.test";

const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createDatabase } = require("../database/db");
const { createApp } = require("../app");

test("Helmet headers are present and CORS allows only the configured origin", async (t) => {
  const db = createDatabase(":memory:");
  const app = createApp(db, { enqueueScan: async () => {} });
  t.after(() => db.close());

  const allowed = await request(app)
    .get("/health")
    .set("Origin", "http://frontend.example.test")
    .expect(200);
  assert.equal(allowed.headers["x-content-type-options"], "nosniff");
  assert.equal(allowed.headers["x-powered-by"], undefined);
  assert.equal(
    allowed.headers["access-control-allow-origin"],
    "http://frontend.example.test",
  );

  const blocked = await request(app)
    .get("/health")
    .set("Origin", "http://untrusted.example.test")
    .expect(200);
  assert.equal(
    blocked.headers["access-control-allow-origin"],
    "http://frontend.example.test",
  );
  assert.notEqual(
    blocked.headers["access-control-allow-origin"],
    "http://untrusted.example.test",
  );
});

test("authentication routes enforce the configured rate limit", async (t) => {
  const db = createDatabase(":memory:");
  const app = createApp(db, { enqueueScan: async () => {} });
  t.after(() => db.close());

  for (let attempt = 0; attempt < 10; attempt += 1) {
    await request(app)
      .post("/api/auth/login")
      .send({ email: "invalid-email", password: "long-enough-password" })
      .expect(400);
  }

  const limited = await request(app)
    .post("/api/auth/login")
    .send({ email: "invalid-email", password: "long-enough-password" })
    .expect(429);
  assert.match(limited.body.error, /Too many authentication attempts/);
});

test("oversized JSON requests receive a client error without stack details", async (t) => {
  const db = createDatabase(":memory:");
  const app = createApp(db, { enqueueScan: async () => {} });
  t.after(() => db.close());

  const response = await request(app)
    .post("/api/auth/login")
    .send({ value: "x".repeat(17 * 1024) })
    .expect(413);
  assert.equal(response.body.stack, undefined);
});
