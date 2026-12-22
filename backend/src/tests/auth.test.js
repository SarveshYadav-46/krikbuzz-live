import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import app from "../app.js";
import User from "../models/User.js";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import Prediction from "../models/Prediction.js";
import ChatMessage from "../models/ChatMessage.js";
import cricketSimulator from "../services/cricketSimulator.js";
import { getLeaderboard } from "../services/predictionService.js";
import { authRateLimiter } from "../middleware/authRateLimit.js";
import { signAuthToken } from "../middleware/authMiddleware.js";
import {
  resetModerationProvider,
  ruleBasedModerationProvider,
  setModerationProvider,
} from "../services/moderationService.js";
import { isTemporaryIdentityEnabled } from "../middleware/identityMiddleware.js";
import { createInitialMatchState } from "../services/cricketEngine.js";

function withServer(fn) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", async () => {
      try {
        const { port } = server.address();
        await fn(`http://127.0.0.1:${port}`);
        server.close(resolve);
      } catch (err) {
        server.close(() => reject(err));
      }
    });
  });
}

function makeQuery(result) {
  const q = {
    select: () => q,
    sort: () => q,
    session: () => q,
    lean: async () => result,
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return q;
}

describe("Part 8 Authentication, JWT, RBAC & Admin Simulation Tests", () => {
  const origReadyState = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
  const origJwtSecret = process.env.JWT_SECRET;
  const origNodeEnv = process.env.NODE_ENV;
  const origBcryptRounds = process.env.BCRYPT_ROUNDS;

  const origUserExists = User.exists;
  const origUserCreate = User.create;
  const origUserFindOne = User.findOne;
  const origUserFindById = User.findById;
  const origMatchExists = Match.exists;
  const origMatchFindOne = Match.findOne;
  const origMatchFindOneAndUpdate = Match.findOneAndUpdate;
  const origBallFind = Ball.find;
  const origBallCount = Ball.countDocuments;
  const origPredAggregate = Prediction.aggregate;
  const origChatCreate = ChatMessage.create;
  const origGenDelivery = cricketSimulator.generateAndPersistDelivery;

  function setupMockAuthDb() {
    process.env.JWT_SECRET = "part8-test-jwt-secret-key-at-least-32-characters-long";
    process.env.BCRYPT_ROUNDS = "10";
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });
    authRateLimiter.reset();
    setModerationProvider(ruleBasedModerationProvider);

    const usersByEmail = new Map();
    const usersById = new Map();
    let idCounter = 1;

    const addUser = (doc) => {
      const hex = String(idCounter++).padStart(24, "0");
      const record = {
        _id: hex,
        name: doc.name,
        email: doc.email.trim().toLowerCase(),
        passwordHash: doc.passwordHash,
        role: doc.role,
        isTestAccount: Boolean(doc.isTestAccount),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      usersByEmail.set(record.email, record);
      usersById.set(record._id, record);
      return record;
    };

    User.exists = async ({ email }) => (usersByEmail.has(email) ? { _id: "exists" } : null);
    User.create = async (doc) => {
      if (usersByEmail.has(doc.email)) {
        const err = new Error("Duplicate email");
        err.code = 11000;
        throw err;
      }
      return addUser(doc);
    };
    User.findOne = ({ email }) => makeQuery(usersByEmail.get(email) || null);
    User.findById = (id) => makeQuery(usersById.get(String(id)) || null);

    return { usersByEmail, usersById, addUser };
  }

  afterEach(() => {
    process.env.JWT_SECRET = origJwtSecret;
    process.env.NODE_ENV = origNodeEnv;
    process.env.BCRYPT_ROUNDS = origBcryptRounds;
    authRateLimiter.reset();
    resetModerationProvider();
    User.exists = origUserExists;
    User.create = origUserCreate;
    User.findOne = origUserFindOne;
    User.findById = origUserFindById;
    Match.exists = origMatchExists;
    Match.findOne = origMatchFindOne;
    Match.findOneAndUpdate = origMatchFindOneAndUpdate;
    Ball.find = origBallFind;
    Ball.countDocuments = origBallCount;
    Prediction.aggregate = origPredAggregate;
    ChatMessage.create = origChatCreate;
    cricketSimulator.generateAndPersistDelivery = origGenDelivery;
    cricketSimulator.isProcessing = false;
    if (origReadyState) {
      Object.defineProperty(mongoose.connection, "readyState", origReadyState);
    }
  });

  it("supports signup, email normalization, bcrypt hashing, duplicate rejection, and blocks public admin escalation", async () => {
    const db = setupMockAuthDb();

    await withServer(async (baseUrl) => {
      const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Cricket Fan",
          email: "  FAN@Example.COM ",
          password: "ExamplePassword123",
          role: "admin", // attempted privilege escalation
          isAdmin: true,
        }),
      });
      const signupBody = await signupRes.json();

      assert.equal(signupRes.status, 201);
      assert.ok(signupBody.token);
      assert.equal(signupBody.user.name, "Cricket Fan");
      assert.equal(signupBody.user.email, "fan@example.com");
      assert.equal(signupBody.user.role, "fan"); // NEVER admin!
      assert.equal(signupBody.user.passwordHash, undefined);
      assert.equal(signupBody.user.password, undefined);

      // Verify password stored as bcrypt hash, not plaintext
      const stored = db.usersByEmail.get("fan@example.com");
      assert.ok(stored);
      assert.notEqual(stored.passwordHash, "ExamplePassword123");
      assert.equal(stored.passwordHash.startsWith("$2"), true);
      assert.equal(await bcrypt.compare("ExamplePassword123", stored.passwordHash), true);

      // Duplicate email rejected with 409
      const dupRes = await fetch(`${baseUrl}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Duplicate",
          email: "fan@example.com",
          password: "AnotherPassword123",
        }),
      });
      assert.equal(dupRes.status, 409);
    });
  });

  it("logs in cleanly, prevents user enumeration, and verifies GET /api/auth/me", async () => {
    setupMockAuthDb();

    await withServer(async (baseUrl) => {
      await fetch(`${baseUrl}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Virat Fan",
          email: "virat@example.com",
          password: "StrongPassword123",
        }),
      });

      const okRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "VIRAT@example.com",
          password: "StrongPassword123",
        }),
      });
      const okBody = await okRes.json();
      assert.equal(okRes.status, 200);
      assert.ok(okBody.token);
      assert.equal(okBody.user.email, "virat@example.com");
      assert.equal(okBody.user.role, "fan");
      assert.equal(okBody.user.passwordHash, undefined);

      // Wrong password vs unknown email MUST return identical message & status
      const badPassRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "virat@example.com",
          password: "WrongPassword999",
        }),
      });
      const badEmailRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "nobody@example.com",
          password: "WrongPassword999",
        }),
      });
      assert.equal(badPassRes.status, 401);
      assert.equal(badEmailRes.status, 401);
      assert.equal((await badPassRes.json()).message, (await badEmailRes.json()).message);

      // GET /api/auth/me works with valid Bearer token
      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${okBody.token}` },
      });
      const meBody = await meRes.json();
      assert.equal(meRes.status, 200);
      assert.equal(meBody.user.email, "virat@example.com");
    });
  });

  it("rejects missing, invalid, tampered, expired JWTs and temporary x-dev-session headers", async () => {
    const db = setupMockAuthDb();
    const user = db.addUser({
      name: "Fan",
      email: "expired@example.com",
      passwordHash: await bcrypt.hash("Password123", 10),
      role: "fan",
    });

    const expiredToken = jwt.sign(
      { sub: user._id, role: "fan" },
      process.env.JWT_SECRET,
      { algorithm: "HS256", expiresIn: "-10s" }
    );
    const wrongSigToken = jwt.sign(
      { sub: user._id, role: "fan" },
      "different-secret-key-that-does-not-match-at-all-1234",
      { algorithm: "HS256", expiresIn: "1h" }
    );

    assert.equal(isTemporaryIdentityEnabled(), false);

    await withServer(async (baseUrl) => {
      // Missing token
      assert.equal((await fetch(`${baseUrl}/api/auth/me`)).status, 401);

      // Expired token
      const expRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${expiredToken}` },
      });
      assert.equal(expRes.status, 401);
      assert.equal((await expRes.json()).code, "TOKEN_EXPIRED");

      // Invalid signature
      const badRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${wrongSigToken}` },
      });
      assert.equal(badRes.status, 401);
      assert.equal((await badRes.json()).code, "INVALID_TOKEN");

      // Temporary dev identity rejected in development AND production
      for (const envMode of ["development", "production"]) {
        process.env.NODE_ENV = envMode;
        const devRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-dev-session": "dev-session-1",
          },
          body: JSON.stringify({ text: "Should fail" }),
        });
        assert.equal(devRes.status, 401);
      }
    });
  });

  it("enforces fan vs admin RBAC on predictions, chat, and simulation endpoints", async () => {
    const db = setupMockAuthDb();
    const fan = db.addUser({
      name: "Regular Fan",
      email: "regfan@example.com",
      passwordHash: await bcrypt.hash("Password123", 10),
      role: "fan",
    });
    const admin = db.addUser({
      name: "Site Admin",
      email: "admin@example.com",
      passwordHash: await bcrypt.hash("AdminPass123!", 10),
      role: "admin",
    });

    const fanToken = signAuthToken(fan);
    const adminToken = signAuthToken(admin);

    const match = createInitialMatchState({ matchId: "demo", lastSeq: 5 });
    Match.exists = async ({ matchId }) => (matchId === "demo" ? { _id: "m1" } : null);
    Match.findOne = () => makeQuery(match);
    Ball.countDocuments = async () => 5;
    ChatMessage.create = async (doc) => ({ ...doc, _id: "chat-1", createdAt: new Date() });
    cricketSimulator.generateAndPersistDelivery = async () => ({
      matchId: "demo",
      transition: "none",
      ball: { seq: 6, over: 1, ball: 0, description: "Dot ball" },
      match: { ...match, lastSeq: 6 },
    });

    await withServer(async (baseUrl) => {
      // Guest CANNOT simulate (401)
      assert.equal(
        (await fetch(`${baseUrl}/api/matches/demo/simulate`, { method: "POST" })).status,
        401
      );

      // Fan CANNOT simulate (403) or read admin status (403)
      const fanSimRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${fanToken}` },
      });
      assert.equal(fanSimRes.status, 403);
      const fanStatusRes = await fetch(`${baseUrl}/api/matches/demo/admin/status`, {
        headers: { Authorization: `Bearer ${fanToken}` },
      });
      assert.equal(fanStatusRes.status, 403);

      // Admin CAN simulate (200) and read admin status (200)
      const adminSimRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(adminSimRes.status, 200);
      assert.equal((await adminSimRes.json()).ball.seq, 6);

      const adminStatusRes = await fetch(`${baseUrl}/api/matches/demo/admin/status`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(adminStatusRes.status, 200);
      assert.equal((await adminStatusRes.json()).ballCount, 5);

      // Admin CANNOT submit fan prediction (403)
      const adminPredRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ innings: 1, over: 0, bucket: "6-10" }),
      });
      assert.equal(adminPredRes.status, 403);

      // BOTH Fan and Admin CAN chat (201)
      const fanChat = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${fanToken}`,
        },
        body: JSON.stringify({ text: "Go India!" }),
      });
      assert.equal(fanChat.status, 201);

      const adminChat = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ text: "Welcome to the match!" }),
      });
      assert.equal(adminChat.status, 201);
      assert.equal((await adminChat.json()).message.userId, admin._id);
    });
  });

  it("rate-limits authentication attempts with HTTP 429", async () => {
    setupMockAuthDb();

    await withServer(async (baseUrl) => {
      let lastStatus = 0;
      let retryAfter = null;
      for (let i = 0; i < 16; i += 1) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "x@example.com", password: "wrong" }),
        });
        lastStatus = res.status;
        if (lastStatus === 429) {
          retryAfter = res.headers.get("retry-after");
          break;
        }
      }
      assert.equal(lastStatus, 429);
      assert.ok(retryAfter);
    });
  });

  it("excludes test prediction records from production leaderboard rankings", async () => {
    setupMockAuthDb();
    let capturedMatchStage = null;
    Prediction.aggregate = async (pipeline) => {
      capturedMatchStage = pipeline[0]?.$match || null;
      return [];
    };

    await getLeaderboard("demo");
    assert.deepEqual(capturedMatchStage, {
      matchId: "demo",
      isTestRecord: { $ne: true },
      userId: { $not: /^dev-user-/ },
    });
  });
});
