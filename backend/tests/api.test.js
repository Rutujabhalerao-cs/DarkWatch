process.env.JWT_SECRET = "test-only-secret-with-at-least-32-characters";
process.env.JWT_EXPIRES_IN = "1h";

const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const { createDatabase } = require("../database/db");
const { createApp } = require("../app");
const { applyScanResult } = require("../services/scanResultConsumer");

test("authenticated API uses per-user data and local synthetic scans", async (t) => {
  const db = createDatabase(":memory:");
  const queuedTasks = [];
  const app = createApp(db, {
    enqueueScan: async (task) => queuedTasks.push(task),
  });
  t.after(() => db.close());

  const account = await request(app)
    .post("/api/auth/register")
    .send({ email: "analyst@example.test", password: "example-password-123" })
    .expect(201);
  assert.ok(account.body.token);
  assert.equal(account.body.user.email, "analyst@example.test");

  await request(app).get("/api/keywords").expect(401);
  const headers = { Authorization: `Bearer ${account.body.token}` };

  const keyword = await request(app)
    .post("/api/keywords")
    .set(headers)
    .send({ value: "Acme Corporation" })
    .expect(201);

  const scan = await request(app)
    .post("/api/scan/simulate")
    .set(headers)
    .send({})
    .expect(202);
  assert.equal(scan.body.mode, "local-mock");
  assert.equal(scan.body.status, "queued");
  assert.equal(queuedTasks.length, 1);
  assert.deepEqual(Object.keys(queuedTasks[0]).sort(), ["keywords", "scan_id"]);
  assert.equal(queuedTasks[0].keywords[0].id, keyword.body.id);

  applyScanResult(db, {
    scan_id: scan.body.id,
    status: "completed",
    sources_checked: 5,
    matches_found: 1,
    findings: [{
      id: randomUUID(),
      scan_id: scan.body.id,
      keyword_id: keyword.body.id,
      keyword: "Acme Corporation",
      source: "mock-source:mock_forum_01",
      detected_at: new Date().toISOString(),
      severity: "medium",
      confidence: "high",
      snippet: "Synthetic fixture mentions Acme Corporation.",
    }],
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  });

  const findings = await request(app)
    .get("/api/findings")
    .set(headers)
    .expect(200);
  assert.ok(findings.body.some((finding) => finding.keyword === "Acme Corporation"));
  const notifications = await request(app)
    .get("/api/notifications")
    .set(headers)
    .expect(200);
  assert.equal(notifications.body.length, 1);
  assert.equal(notifications.body[0].status, "mocked");
  assert.match(notifications.body[0].body, /No email was sent/);
  await request(app)
    .patch("/api/settings/notifications")
    .set(headers)
    .send({ email_alerts_enabled: false })
    .expect(200)
    .expect((response) => assert.equal(response.body.email_alerts_enabled, false));
  await request(app)
    .get(`/api/scan/status/${scan.body.id}`)
    .set(headers)
    .expect(200)
    .expect((response) => assert.equal(response.body.status, "completed"));

  const report = await request(app)
    .post("/api/reports/generate")
    .set(headers)
    .send({ format: "csv" })
    .expect(201);
  assert.match(report.body.content, /"keyword"/);
  await request(app)
    .get(`/api/reports/${report.body.id}/download`)
    .set(headers)
    .expect("Content-Type", /text\/csv/)
    .expect(200);

  await request(app)
    .patch(`/api/keywords/${keyword.body.id}`)
    .set(headers)
    .send({ enabled: false })
    .expect(200);
  await request(app).get("/api/dashboard/stats").set(headers).expect(200);
});

test("registration validates passwords and does not allow duplicate accounts", async (t) => {
  const db = createDatabase(":memory:");
  const app = createApp(db);
  t.after(() => db.close());

  await request(app)
    .post("/api/auth/register")
    .send({ email: "person@example.test", password: "short" })
    .expect(400);

  const valid = { email: "person@example.test", password: "example-password-123" };
  await request(app).post("/api/auth/register").send(valid).expect(201);
  await request(app).post("/api/auth/register").send(valid).expect(409);
});

test("registration hashes passwords and login returns an authenticated token", async (t) => {
  const db = createDatabase(":memory:");
  const app = createApp(db, { enqueueScan: async () => {} });
  t.after(() => db.close());

  const credentials = {
    email: "secure@example.test",
    password: "example-password-123",
  };
  const registration = await request(app)
    .post("/api/auth/register")
    .send(credentials)
    .expect(201);
  const storedUser = db
    .prepare("SELECT password_hash FROM users WHERE email = ?")
    .get(credentials.email);

  assert.notEqual(storedUser.password_hash, credentials.password);
  assert.equal(await bcrypt.compare(credentials.password, storedUser.password_hash), true);
  assert.equal(Object.hasOwn(registration.body.user, "password_hash"), false);
  assert.equal(registration.body.token.includes(process.env.JWT_SECRET), false);

  const login = await request(app)
    .post("/api/auth/login")
    .send(credentials)
    .expect(200);
  await request(app)
    .get("/api/findings")
    .set("Authorization", `Bearer ${login.body.token}`)
    .expect(200);
  await request(app)
    .post("/api/auth/login")
    .send({ ...credentials, password: "incorrect-password-123" })
    .expect(401);
});

test("keyword CRUD is scoped to the authenticated user", async (t) => {
  const db = createDatabase(":memory:");
  const app = createApp(db, { enqueueScan: async () => {} });
  t.after(() => db.close());

  async function register(email) {
    const response = await request(app)
      .post("/api/auth/register")
      .send({ email, password: "example-password-123" })
      .expect(201);
    return { Authorization: `Bearer ${response.body.token}` };
  }

  const ownerHeaders = await register("owner@example.test");
  const otherHeaders = await register("other@example.test");
  const created = await request(app)
    .post("/api/keywords")
    .set(ownerHeaders)
    .send({ value: "Project Phoenix" })
    .expect(201);

  await request(app)
    .post("/api/keywords")
    .set(ownerHeaders)
    .send({ value: "project phoenix" })
    .expect(409);
  await request(app)
    .get("/api/keywords")
    .set(ownerHeaders)
    .expect(200)
    .expect((response) => assert.equal(response.body.length, 1));
  await request(app)
    .patch(`/api/keywords/${created.body.id}`)
    .set(ownerHeaders)
    .send({ enabled: false })
    .expect(200)
    .expect((response) => assert.equal(response.body.enabled, false));
  await request(app)
    .delete(`/api/keywords/${created.body.id}`)
    .set(otherHeaders)
    .expect(404);
  await request(app)
    .delete(`/api/keywords/${created.body.id}`)
    .set(ownerHeaders)
    .expect(204);
  await request(app)
    .get("/api/keywords")
    .set(ownerHeaders)
    .expect(200)
    .expect((response) => assert.deepEqual(response.body, []));
});

test("keyword updates can rename values without bypassing validation or uniqueness", async (t) => {
  const db = createDatabase(":memory:");
  const app = createApp(db, { enqueueScan: async () => {} });
  t.after(() => db.close());

  const account = await request(app)
    .post("/api/auth/register")
    .send({ email: "rename@example.test", password: "example-password-123" })
    .expect(201);
  const headers = { Authorization: `Bearer ${account.body.token}` };
  const first = await request(app)
    .post("/api/keywords")
    .set(headers)
    .send({ value: "Project Phoenix" })
    .expect(201);
  const second = await request(app)
    .post("/api/keywords")
    .set(headers)
    .send({ value: "Project Atlas" })
    .expect(201);

  await request(app)
    .patch(`/api/keywords/${first.body.id}`)
    .set(headers)
    .send({ value: "Project Orion" })
    .expect(200)
    .expect((response) => {
      assert.equal(response.body.value, "Project Orion");
      assert.equal(response.body.enabled, true);
    });
  await request(app)
    .patch(`/api/keywords/${first.body.id}`)
    .set(headers)
    .send({ value: second.body.value })
    .expect(409);
  await request(app)
    .patch(`/api/keywords/${first.body.id}`)
    .set(headers)
    .send({ value: "  " })
    .expect(400);
});
