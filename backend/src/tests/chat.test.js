import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import mongoose from "mongoose";
import { WebSocket } from "ws";
import app from "../app.js";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import ChatMessage from "../models/ChatMessage.js";
import User from "../models/User.js";
import { signAuthToken } from "../middleware/authMiddleware.js";
import chatRateLimiter, {
  SlidingWindowRateLimiter,
} from "../services/rateLimitService.js";
import {
  moderateMessage,
  resetModerationProvider,
  ruleBasedModerationProvider,
  setModerationProvider,
} from "../services/moderationService.js";
import {
  chatAttemptRateLimiter,
  sendChatMessage,
} from "../services/chatService.js";
import { attachWebSocketServer } from "../websocket/wsServer.js";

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

describe("Rate Limiter Unit Tests", () => {
  it("allows 5 accepted messages per 10s, rejects 6th, and recovers after 10s", () => {
    const limiter = new SlidingWindowRateLimiter({
      maxMessages: 5,
      windowMs: 10_000,
    });
    const t0 = 1_000_000;

    for (let i = 0; i < 5; i += 1) {
      const slot = limiter.reserveSlot("u1", t0 + i * 100);
      assert.equal(slot.allowed, true);
      slot.commit(t0 + i * 100);
    }

    // 6th within 10s must fail with retry timing
    const sixth = limiter.reserveSlot("u1", t0 + 1_000);
    assert.equal(sixth.allowed, false);
    assert.ok(sixth.retryAfterMs > 0 && sixth.retryAfterMs <= 10_000);
    assert.ok(sixth.retryAfterSeconds >= 1);

    // After 10s slide past oldest message, next message is allowed again
    const recovered = limiter.reserveSlot("u1", t0 + 10_001);
    assert.equal(recovered.allowed, true);
    recovered.commit(t0 + 10_001);
  });

  it("releases slot when a message is rejected so only accepted messages count", () => {
    const limiter = new SlidingWindowRateLimiter({
      maxMessages: 5,
      windowMs: 10_000,
    });
    const t0 = 2_000_000;

    // 3 rejected attempts
    for (let i = 0; i < 3; i += 1) {
      const slot = limiter.reserveSlot("u1", t0);
      assert.equal(slot.allowed, true);
      slot.release();
    }

    // All 5 accepted slots are still available
    for (let i = 0; i < 5; i += 1) {
      const slot = limiter.reserveSlot("u1", t0);
      assert.equal(slot.allowed, true);
      slot.commit(t0);
    }
    assert.equal(limiter.reserveSlot("u1", t0).allowed, false);
  });
});

describe("Moderation Service Tests", () => {
  afterEach(() => {
    resetModerationProvider();
  });

  it("blocks abusive, threatening, and obfuscated messages while allowing clean cricket chat", async () => {
    // Exercise Part 5 rule-based layer directly
    setModerationProvider(ruleBasedModerationProvider);
    const clean = await moderateMessage("What a classic cover drive by Kohli!");
    assert.equal(clean.allowed, true);
    assert.equal(clean.status, "accepted");
    assert.equal(clean.provider, "rule-based-v1");

    const abusive = await moderateMessage("You are a fucking idiot");
    assert.equal(abusive.allowed, false);
    assert.equal(abusive.status, "rejected");

    const obfuscated = await moderateMessage("f.u.c.k this");
    assert.equal(obfuscated.allowed, false);

    const threat = await moderateMessage("I will kill you after the match");
    assert.equal(threat.allowed, false);

    // Ensure non-abusive word containing substring doesn't false-positive
    const classy = await moderateMessage("That shot had real class!");
    assert.equal(classy.allowed, true);
  });

  it("supports replacing moderation provider without rewriting chatService (Part 6 ready)", async () => {
    setModerationProvider(async () => ({
      allowed: false,
      status: "rejected",
      reason: "Custom provider blocked.",
      provider: "mock-ai-provider",
    }));

    const res = await moderateMessage("Hello");
    assert.equal(res.allowed, false);
    assert.equal(res.provider, "mock-ai-provider");
  });
});

describe("Fan Chat API, Concurrency, Security & WebSocket Tests", () => {
  const originalReadyStateDesc = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    "readyState"
  );
  const originalNodeEnv = process.env.NODE_ENV;
  const origMatchExists = Match.exists;
  const origBallFind = Ball.find;
  const origChatCreate = ChatMessage.create;
  const origChatFind = ChatMessage.find;
  const origUserFindById = User.findById;
  const originalJwtSecret = process.env.JWT_SECRET;
  const testFanUser = {
    _id: "507f1f77bcf86cd799439021",
    name: "Demo Fan 1",
    email: "chatfan1@test.local",
    role: "fan",
    isTestAccount: false,
  };
  const makeFanHeaders = () => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${signAuthToken(testFanUser)}`,
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    process.env.JWT_SECRET = originalJwtSecret;
    chatRateLimiter.reset();
    chatAttemptRateLimiter.reset();
    resetModerationProvider();
    Match.exists = origMatchExists;
    Ball.find = origBallFind;
    ChatMessage.create = origChatCreate;
    ChatMessage.find = origChatFind;
    User.findById = origUserFindById;
    if (originalReadyStateDesc) {
      Object.defineProperty(
        mongoose.connection,
        "readyState",
        originalReadyStateDesc
      );
    }
  });

  function setupMockChatDb({ validMatches = ["demo", "other-match"] } = {}) {
    process.env.JWT_SECRET = "test-jwt-secret-key-must-be-at-least-32-chars-long";
    // Use deterministic rule-based provider for Part 5 chat tests
    setModerationProvider(ruleBasedModerationProvider);
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });
    User.findById = (id) => ({
      select: () => ({
        lean: async () => (String(id) === testFanUser._id ? { ...testFanUser } : null),
      }),
    });

    const store = [];
    Match.exists = async ({ matchId }) =>
      validMatches.includes(matchId) ? { _id: "m1" } : null;

    Ball.find = () => ({
      sort: () => ({
        select: () => ({
          lean: async () => [],
        }),
      }),
    });

    ChatMessage.create = async (doc) => {
      // Simulate tiny async DB latency so concurrent requests truly overlap
      await new Promise((r) => setTimeout(r, 15));
      const saved = {
        ...doc,
        _id: `msg-${store.length + 1}`,
        createdAt: doc.createdAt || new Date(),
      };
      store.push(saved);
      return saved;
    };

    ChatMessage.find = (query) => {
      let rows = store.filter((m) => {
        if (query.matchId && m.matchId !== query.matchId) return false;
        if (query.moderationStatus && m.moderationStatus !== query.moderationStatus) {
          return false;
        }
        if (query.createdAt?.$lt && !(m.createdAt < query.createdAt.$lt)) {
          return false;
        }
        return true;
      });
      rows = [...rows].sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          String(b._id).localeCompare(String(a._id))
      );
      let limitVal = rows.length;
      const chain = {
        sort: () => chain,
        limit: (n) => {
          limitVal = n;
          return chain;
        },
        select: () => chain,
        lean: async () => rows.slice(0, limitVal),
      };
      return chain;
    };

    return store;
  }

  it("handles submission, validation, abuse (422), spoofing rejection, and XSS-safe plain text persistence", async () => {
    const store = setupMockChatDb();

    await withServer(async (baseUrl) => {
      const authHeaders = makeFanHeaders();
      // Valid submission with spoofed userId/userName -> server ignores spoofed fields
      const okRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          userId: "spoofed-admin",
          userName: "Fake Admin",
          text: "Great boundary!",
        }),
      });
      const okBody = await okRes.json();
      assert.equal(okRes.status, 201);
      assert.equal(okBody.message.type, "chat");
      assert.equal(okBody.message.userId, testFanUser._id);
      assert.equal(okBody.message.userName, "Demo Fan 1");
      assert.equal(okBody.message.text, "Great boundary!");

      // Empty message rejected with 400
      const emptyRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ text: "   " }),
      });
      assert.equal(emptyRes.status, 400);

      // Too-long message (>300 chars) rejected with 400
      const longRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ text: "a".repeat(301) }),
      });
      assert.equal(longRes.status, 400);

      // Abusive message rejected with 422 and NOT exposed in public history
      const abuseRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ text: "You fucking idiot!" }),
      });
      assert.equal(abuseRes.status, 422);

      // Potentially malicious script payload stored as plain text (rendered safely by React)
      const xssText = "<script>alert('xss')</script> Nice six!";
      const xssRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ text: xssText }),
      });
      assert.equal(xssRes.status, 201);

      // Verify frontend ChatMessage.jsx has NO dangerouslySetInnerHTML
      const chatMsgSource = fs.readFileSync(
        new URL("../../../frontend/src/components/ChatMessage.jsx", import.meta.url),
        "utf8"
      );
      assert.equal(chatMsgSource.includes("dangerouslySetInnerHTML"), false);

      // Public GET returns ONLY accepted messages in chronological order
      const histRes = await fetch(`${baseUrl}/api/matches/demo/chat?limit=50`);
      const histBody = await histRes.json();
      assert.equal(histRes.status, 200);
      assert.equal(histBody.messages.length, 2);
      assert.equal(histBody.messages[0].text, "Great boundary!");
      assert.equal(histBody.messages[1].text, xssText);
      assert.equal(store.filter((m) => m.moderationStatus === "rejected").length, 1);

      // Production disables temporary identity
      process.env.NODE_ENV = "production";
      const prodRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-dev-session": "dev-session-1",
        },
        body: JSON.stringify({ text: "Blocked in prod" }),
      });
      assert.equal(prodRes.status, 401);
    });
  });

  it("enforces 5-per-10s rate limit across 6 sequential and 10 concurrent requests", async () => {
    setupMockChatDb();

    await withServer(async (baseUrl) => {
      const authHeaders = makeFanHeaders();
      // Sequential: first 5 pass, 6th returns 429 with Retry-After header
      for (let i = 1; i <= 5; i += 1) {
        const res = await fetch(`${baseUrl}/api/matches/demo/chat`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ text: `Cheer #${i}` }),
        });
        assert.equal(res.status, 201);
      }

      const sixth = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ text: "Cheer #6" }),
      });
      assert.equal(sixth.status, 429);
      assert.ok(sixth.headers.get("retry-after"));
      const sixthBody = await sixth.json();
      assert.ok(sixthBody.retryAfterMs > 0);
      assert.ok(sixthBody.retryAfterSeconds >= 1);
    });

    // Concurrent: 10 simultaneous requests for dev-user-2 -> exactly 5 accepted, 5 rate-limited
    const limiter = new SlidingWindowRateLimiter({ maxMessages: 5, windowMs: 10_000 });
    const concurrentResults = await Promise.allSettled(
      Array.from({ length: 10 }, (_, idx) =>
        sendChatMessage({
          matchId: "demo",
          user: { userId: "dev-user-2", userName: "Demo Fan 2" },
          text: `Concurrent shot ${idx + 1}!`,
          rateLimiter: limiter,
        })
      )
    );

    const accepted = concurrentResults.filter((r) => r.status === "fulfilled");
    const rejected429 = concurrentResults.filter(
      (r) => r.status === "rejected" && r.reason?.statusCode === 429
    );
    assert.equal(accepted.length, 5);
    assert.equal(rejected429.length, 5);
  });

  it("broadcasts accepted chat only to the matching room and allows history recovery on reconnect", async () => {
    setupMockChatDb({ validMatches: ["demo", "other-match"] });

    const server = http.createServer(app);
    const wsManager = attachWebSocketServer(server, { path: "/ws" });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();

    try {
      const demoWs = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
      const otherWs = new WebSocket(
        `ws://127.0.0.1:${port}/ws?matchId=other-match&since=0`
      );
      const demoMsgs = [];
      const otherMsgs = [];
      demoWs.on("message", (raw) => demoMsgs.push(JSON.parse(raw.toString())));
      otherWs.on("message", (raw) => otherMsgs.push(JSON.parse(raw.toString())));

      await Promise.all([
        new Promise((r) => demoWs.once("open", r)),
        new Promise((r) => otherWs.once("open", r)),
      ]);
      await new Promise((r) => setTimeout(r, 60));

      const authHeaders = makeFanHeaders();
      // Post message to "demo"
      const postRes = await fetch(`http://127.0.0.1:${port}/api/matches/demo/chat`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ text: "What a yorker!" }),
      });
      assert.equal(postRes.status, 201);
      const posted = await postRes.json();

      await new Promise((r) => setTimeout(r, 60));

      const demoChats = demoMsgs.filter((m) => m.type === "chat");
      const otherChats = otherMsgs.filter((m) => m.type === "chat");
      assert.equal(demoChats.length, 1);
      assert.equal(otherChats.length, 0);
      assert.equal(demoChats[0].messageId, posted.message.messageId);
      assert.equal(demoChats[0].text, "What a yorker!");

      // Disconnect, send another message, reconnect & recover via GET /api/matches/demo/chat
      demoWs.close(1000);
      await fetch(`http://127.0.0.1:${port}/api/matches/demo/chat`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ text: "Missed while offline!" }),
      });

      const recovered = await fetch(
        `http://127.0.0.1:${port}/api/matches/demo/chat?limit=50`
      ).then((r) => r.json());
      assert.equal(recovered.messages.length, 2);
      assert.deepEqual(
        recovered.messages.map((m) => m.text),
        ["What a yorker!", "Missed while offline!"]
      );

      // Verify unique messageIds (no duplicates)
      const uniqueIds = new Set(recovered.messages.map((m) => m.messageId));
      assert.equal(uniqueIds.size, 2);

      otherWs.close(1000);
    } finally {
      await wsManager.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
