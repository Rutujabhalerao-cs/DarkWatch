const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { emailSchema, passwordSchema } = require("../services/validation");

function createAuthController(db) {
  const insertUser = db.prepare(
    "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
  );
  const insertNotificationSettings = db.prepare(
    "INSERT INTO notification_settings (user_id, email_alerts_enabled) VALUES (?, 1)",
  );
  const findUser = db.prepare("SELECT * FROM users WHERE email = ?");
  const dummyPasswordHash = bcrypt.hash("darkwatch-unusable-dummy-password", 12);

  async function register(req, res, next) {
    try {
      const body = req.body || {};
      const email = emailSchema.parse(body.email);
      const password = passwordSchema.parse(body.password);
      const passwordHash = await bcrypt.hash(password, 12);
      const id = randomUUID();
      const createAccount = db.transaction(() => {
        insertUser.run(id, email, passwordHash, new Date().toISOString());
        insertNotificationSettings.run(id);
      });
      createAccount();
      return res.status(201).json({ token: signToken(id), user: { id, email } });
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "An account with this email already exists." });
      }
      return next(error);
    }
  }

  async function login(req, res, next) {
    try {
      const body = req.body || {};
      const email = emailSchema.parse(body.email);
      const password = passwordSchema.parse(body.password);
      const user = findUser.get(email);
      const passwordHash = user ? user.password_hash : await dummyPasswordHash;
      const passwordMatches = await bcrypt.compare(password, passwordHash);
      if (!user || !passwordMatches) {
        return res.status(401).json({ error: "Email or password is incorrect." });
      }
      return res.json({
        token: signToken(user.id),
        user: { id: user.id, email: user.email },
      });
    } catch (error) {
      return next(error);
    }
  }

  function signToken(userId) {
    return jwt.sign({ sub: userId }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || "1h",
      issuer: "darkwatch",
      audience: "darkwatch-api",
    });
  }

  return { register, login };
}

module.exports = { createAuthController };
