import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import app from "../app.js";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import ChatMessage from "../models/ChatMessage.js";
import {
  DEFAULT_COMMENTARY_BATCH_SIZE,
  DEFAULT_COMMENTARY_BATCH_WINDOW_MS,
  getAiBudgetConfig,
  getCommentaryConfig,
} from "../config/aiConfig.js";
import {
  GroqClient,
  parseResetDurationMs,
  resetGroqClient,
  setGroqClient,
} from "../services/groqClient.js";
import {
  CommentaryQueue,
  DEFAULT_BATCH_SIZE,
  DEFAULT_BATCH_WINDOW_MS,
  GroundedCommentaryCache,
  buildFallbackCommentary,
  extractGroundedTemplate,
} from "../services/commentaryService.js";
import {
  ModerationUnavailableError,
  groqModerationProvider,
  resetModerationProvider,
} from "../services/moderationService.js";
import { sendChatMessage, chatAttemptRateLimiter } from "../services/chatService.js";
import chatRateLimiter from "../services/rateLimitService.js";
import { answerMatchQuestion, askRateLimiter } from "../services/askService.js";
import { createInitialMatchState } from "../services/cricketEngine.js";

function makeBall(seq = 1, overrides = {}) {
  return {
    matchId: "demo",
    seq,
    cycleNumber: 1,
    innings: 1,
    inningsId: "cycle-1-inn-1",
    over: Math.floor((seq - 1) / 6),
    ball: ((seq - 1) % 6) + 1,
    batter: "Rohit Sharma",
    runs: 4,
    batterRuns: 4,
    extraType: "none",
    isWicket: false,
    isLegal: true,
    description: "FOUR!",
    commentary: null,
    commentarySource: null,
    commentaryStatus: "pending",
    scoreboard: {
      totalRuns: 24 + seq,
      wickets: 1,
      legalBalls: 12 + seq,
      overs: `${Math.floor((12 + seq) / 6)}.${(12 + seq) % 6}`,
      runRate: 10.5,
      battingTeam: "India",
      bowlingTeam: "Australia",
      innings: 1,
      inningsId: "cycle-1-inn-1",
      striker: "Rohit Sharma",
      nonStriker: "Virat Kohli",
    },
    timestamp: new Date(),
    ...overrides,
  };
}

function makeBudgetConfig(overrides = {}) {
  return {
    dailyRequestLimit: 10,
    commentaryDailyLimit: 2,
    summaryDailyLimit: 1,
    askDailyLimit: 2,
    moderationReserve: 5,
    highPriorityReserve: 7,
    lowQuotaMinRequests: 1,
    minLowPriorityTokens: 250,
    freshnessMs: 60_000,
    maxCooldownMs: 86_400_000,
    defaultDailyCooldownMs: 3_600_000,
    ...overrides,
  };
}

function makePrimaryConfig() {
  return {
    provider: "groq",
    apiKey: "secret-primary-key",
    model: "groq-test-model",
    baseUrl: "https://primary.invalid/v1",
    timeoutMs: 2000,
    maxRetries: 0,
    maxConcurrency: 2,
    supportsJsonMode: true,
  };
}

function makeSecondaryConfig() {
  return {
    provider: "secondary",
    apiKey: "secret-secondary-key",
    model: "secondary-test-model",
    baseUrl: "https://secondary.invalid/v1",
    timeoutMs: 2000,
    maxRetries: 0,
    supportsJsonMode: true,
  };
}

function mockJsonResponse(content, { model = "test-model", headers = {} } = {}) {
  return {
    ok: true,
    status: 200,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    json: async () => ({
      choices: [{ message: { content } }],
      model,
    }),
  };
}

describe("AI Quota Exhaustion, Reservation, Failover & Recovery Tests", () => {
  const origReady = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
  const origMatchExists = Match.exists;
  const origMatchFindOne = Match.findOne;
  const origBallFind = Ball.find;
  const origBallUpdate = Ball.findOneAndUpdate;
  const origChatCreate = ChatMessage.create;

  afterEach(() => {
    resetGroqClient();
    resetModerationProvider();
    askRateLimiter.reset();
    chatRateLimiter.reset();
    chatAttemptRateLimiter.reset();
    Match.exists = origMatchExists;
    Match.findOne = origMatchFindOne;
    Ball.find = origBallFind;
    Ball.findOneAndUpdate = origBallUpdate;
    ChatMessage.create = origChatCreate;
    if (origReady) {
      Object.defineProperty(mongoose.connection, "readyState", origReady);
    }
  });

  it("parses Groq compound reset durations, seconds, and rejects invalid headers", () => {
    assert.equal(parseResetDurationMs("14h23m10s"), (14 * 3600 + 23 * 60 + 10) * 1000);
    assert.equal(parseResetDurationMs("2m59.5s"), Math.ceil((2 * 60 + 59.5) * 1000));
    assert.equal(parseResetDurationMs("500ms"), 500);
    assert.equal(parseResetDurationMs("3600"), 3_600_000);
    assert.equal(parseResetDurationMs("999h", 86_400_000), 86_400_000);
    assert.equal(parseResetDurationMs("not-a-duration"), null);
    assert.equal(parseResetDurationMs(null), null);
  });

  it("uses a batching window suited for 3-second deliveries instead of 180ms", () => {
    const cfg = getCommentaryConfig();
    const budget = getAiBudgetConfig();
    assert.equal(DEFAULT_BATCH_SIZE, DEFAULT_COMMENTARY_BATCH_SIZE);
    assert.equal(DEFAULT_BATCH_WINDOW_MS, DEFAULT_COMMENTARY_BATCH_WINDOW_MS);
    assert.ok(cfg.batchSize >= 6, `Expected batchSize >= 6, got ${cfg.batchSize}`);
    assert.ok(
      cfg.batchWindowMs >= 15_000,
      `Expected batchWindowMs >= 15000ms for 3s deliveries, got ${cfg.batchWindowMs}`
    );
    assert.ok(budget.moderationReserve >= 50, "Moderation reserve must be protected by default");
  });

  it("enforces daily feature budgets and reserves capacity for moderation and Ask", async () => {
    let calls = 0;
    const nowMs = Date.parse("2026-12-22T10:00:00.000Z");
    const client = new GroqClient({
      now: () => nowMs,
      getConfig: makePrimaryConfig,
      getBudgetConfig: () => makeBudgetConfig(),
      fetchImpl: async () => {
        calls += 1;
        return mockJsonResponse('{"decision":"allow","reason":"ok"}');
      },
    });

    // Commentary allowed up to commentaryDailyLimit (2)
    await client.chatCompletion({
      messages: [{ role: "user", content: "c1" }],
      priority: "low",
      feature: "commentary",
    });
    await client.chatCompletion({
      messages: [{ role: "user", content: "c2" }],
      priority: "low",
      feature: "commentary",
    });

    // 3rd commentary deferred cleanly without hitting API
    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "c3" }],
          priority: "low",
          feature: "commentary",
        }),
      (err) => err.code === "AI_QUOTA_DEFERRED"
    );
    assert.equal(calls, 2);

    // Summary gets its 1 slot
    await client.chatCompletion({
      messages: [{ role: "user", content: "s1" }],
      priority: "normal",
      feature: "summary",
    });
    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "s2" }],
          priority: "normal",
          feature: "summary",
        }),
      (err) => err.code === "AI_QUOTA_DEFERRED"
    );

    // Ask gets its 2 slots
    await client.chatCompletion({
      messages: [{ role: "user", content: "a1" }],
      priority: "high",
      feature: "ask",
    });
    await client.chatCompletion({
      messages: [{ role: "user", content: "a2" }],
      priority: "high",
      feature: "ask",
    });
    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "a3" }],
          priority: "high",
          feature: "ask",
        }),
      (err) => err.code === "AI_QUOTA_DEFERRED"
    );

    // Remaining 5 slots are ALL reserved exclusively for moderation!
    for (let i = 0; i < 5; i += 1) {
      const res = await client.chatCompletion({
        messages: [{ role: "user", content: `m${i}` }],
        priority: "high",
        feature: "moderation",
      });
      assert.equal(res.provider, "groq");
    }
    assert.equal(calls, 10);

    // 11th request hits AI_DAILY_BUDGET_EXHAUSTED
    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "m-over" }],
          priority: "high",
          feature: "moderation",
        }),
      (err) => err.code === "AI_DAILY_BUDGET_EXHAUSTED"
    );
    assert.equal(calls, 10);
  });

  it("holds daily 429 cooldown past 60s and recovers after reset or UTC day rollover", async () => {
    let clock = Date.parse("2026-12-22T23:00:00.000Z");
    let return429 = true;
    let calls = 0;

    const client = new GroqClient({
      now: () => clock,
      getConfig: makePrimaryConfig,
      getBudgetConfig: () => makeBudgetConfig({ dailyRequestLimit: 100 }),
      fetchImpl: async () => {
        calls += 1;
        if (return429) {
          return {
            ok: false,
            status: 429,
            headers: {
              get: (name) => {
                if (name === "x-ratelimit-remaining-requests") return "0";
                if (name === "x-ratelimit-reset-requests") return "2h0m0s";
                return null;
              },
            },
          };
        }
        return mockJsonResponse('{"decision":"allow","reason":"recovered"}');
      },
    });

    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "m1" }],
          priority: "high",
          feature: "moderation",
        }),
      (err) => err.status === 429
    );
    assert.equal(calls, 1);

    // 90 seconds later (past the old 60s staleness bug!) cooldown must STILL be active
    clock += 90_000;
    assert.equal(client.isLowQuota(), true);
    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "c1" }],
          priority: "low",
          feature: "commentary",
        }),
      (err) => err.code === "AI_QUOTA_DEFERRED"
    );
    assert.equal(calls, 1);

    // Advance past 2h reset + UTC day rollover -> automatic recovery succeeds!
    return429 = false;
    clock += 2 * 3_600_000 + 1000;
    const recovered = await client.chatCompletion({
      messages: [{ role: "user", content: "m2" }],
      priority: "high",
      feature: "moderation",
    });
    assert.equal(recovered.provider, "groq");
    assert.equal(calls, 2);
    assert.equal(client.getQuotaStatus().dailyUsage.total, 1);
  });

  it("opens circuit breaker on repeated 5xx outages and recovers after cooldown", async () => {
    let clock = Date.parse("2026-12-22T12:00:00.000Z");
    let failOutage = true;
    let calls = 0;

    const client = new GroqClient({
      now: () => clock,
      getConfig: makePrimaryConfig,
      getBudgetConfig: () => makeBudgetConfig({ dailyRequestLimit: 100 }),
      circuitBreakerThreshold: 2,
      circuitBreakerBaseMs: 30_000,
      fetchImpl: async () => {
        calls += 1;
        if (failOutage) {
          return {
            ok: false,
            status: 503,
            headers: { get: () => null },
          };
        }
        return mockJsonResponse('{"decision":"allow","reason":"back"}');
      },
    });

    // Two 503 failures trip circuit breaker
    for (let i = 0; i < 2; i += 1) {
      await assert.rejects(() =>
        client.chatCompletion({
          messages: [{ role: "user", content: "m" }],
          priority: "high",
          feature: "moderation",
        })
      );
    }
    assert.equal(calls, 2);
    assert.equal(client.getQuotaStatus().outageActive, true);

    // Immediate call fails fast with AI_CIRCUIT_OPEN (zero network calls)
    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "m" }],
          priority: "high",
          feature: "moderation",
        }),
      (err) => err.code === "AI_CIRCUIT_OPEN"
    );
    assert.equal(calls, 2);

    // After 30s cooldown, provider recovers and closes circuit breaker
    failOutage = false;
    clock += 31_000;
    const res = await client.chatCompletion({
      messages: [{ role: "user", content: "m" }],
      priority: "high",
      feature: "moderation",
    });
    assert.equal(res.provider, "groq");
    assert.equal(client.getQuotaStatus().outageActive, false);
    assert.equal(client.getQuotaStatus().secondary.consecutiveFailures, 0);
  });

  it("fails over to secondary LLM provider when Groq hits 429, and returns to Groq after recovery", async () => {
    let clock = Date.parse("2026-12-22T12:00:00.000Z");
    let primaryDown = true;
    const hitUrls = [];

    const client = new GroqClient({
      now: () => clock,
      getConfig: makePrimaryConfig,
      getSecondaryConfig: makeSecondaryConfig,
      getBudgetConfig: () => makeBudgetConfig({ dailyRequestLimit: 100 }),
      fetchImpl: async (url) => {
        hitUrls.push(url);
        if (url.includes("primary.invalid") && primaryDown) {
          return {
            ok: false,
            status: 429,
            headers: {
              get: (name) => (name === "retry-after" ? "60" : null),
            },
          };
        }
        if (url.includes("secondary.invalid")) {
          return mockJsonResponse('{"decision":"allow","reason":"secondary ok"}', {
            model: "secondary-test-model",
          });
        }
        return mockJsonResponse('{"decision":"allow","reason":"primary recovered"}', {
          model: "groq-test-model",
        });
      },
    });

    setGroqClient(client);

    // 1. Primary 429 -> seamless failover to secondary provider
    const modResult = await groqModerationProvider("What a great match!");
    assert.equal(modResult.allowed, true);
    assert.equal(modResult.provider, "secondary-ai");
    assert.equal(hitUrls.length, 2);

    // 2. While primary is in cooldown, calls skip primary directly to secondary
    const modResult2 = await groqModerationProvider("Another nice six!");
    assert.equal(modResult2.allowed, true);
    assert.equal(modResult2.provider, "secondary-ai");
    assert.equal(hitUrls.length, 3);
    assert.ok(hitUrls[2].includes("secondary.invalid"));

    // 3. Ask the Match labels secondary classifier accurately
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });
    const match = createInitialMatchState();
    Match.findOne = () => ({ select: () => ({ lean: async () => match }) });
    // Temporarily return intent JSON from secondary
    client.fetchImpl = async (url) => {
      hitUrls.push(url);
      if (url.includes("secondary.invalid")) {
        return mockJsonResponse('{"intent":"current_score","playerName":null}');
      }
      return mockJsonResponse('{"decision":"allow","reason":"primary ok"}');
    };
    const askRes = await answerMatchQuestion({
      matchId: "demo",
      user: { userId: "u1" },
      question: "What is the score?",
    });
    assert.equal(askRes.classifier, "secondary");
    assert.equal(askRes.supported, true);

    // 4. After primary cooldown expires, traffic automatically returns to primary Groq
    primaryDown = false;
    clock += 61_000;
    const recoveredMod = await groqModerationProvider("Back to primary!");
    assert.equal(recoveredMod.allowed, true);
    assert.equal(recoveredMod.provider, "groq-ai");
    assert.ok(hitUrls[hitUrls.length - 1].includes("primary.invalid"));
  });

  it("never publishes unmoderated chat when both primary and secondary quotas are exhausted", async () => {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });
    Match.exists = async () => ({ _id: "ok" });

    let created = false;
    ChatMessage.create = async () => {
      created = true;
      return {};
    };

    const client = new GroqClient({
      getConfig: makePrimaryConfig,
      getSecondaryConfig: makeSecondaryConfig,
      getBudgetConfig: () => makeBudgetConfig({ dailyRequestLimit: 1 }),
      fetchImpl: async () => ({
        ok: false,
        status: 429,
        headers: { get: () => "3600" },
      }),
    });
    setGroqClient(client);

    await assert.rejects(
      () =>
        sendChatMessage({
          matchId: "demo",
          user: { userId: "u-exhausted", userName: "Fan" },
          text: "Hello everyone!",
        }),
      (err) => err.statusCode === 503 && err.code === "MODERATION_UNAVAILABLE"
    );
    assert.equal(created, false);

    // Subsequent call after cooldown is also blocked cleanly with ModerationUnavailableError
    await assert.rejects(
      () => groqModerationProvider("Still paused"),
      (err) => err instanceof ModerationUnavailableError && err.statusCode === 503
    );
    assert.equal(created, false);
  });

  it("reuses validated AI commentary templates safely and never labels them or fallback as AI", () => {
    const cache = new GroundedCommentaryCache({ maxTotal: 20, maxPerOutcome: 4 });
    const ball1 = makeBall(1, {
      over: 2,
      ball: 1,
      batter: "Rohit Sharma",
      runs: 4,
      scoreboard: {
        totalRuns: 24,
        wickets: 1,
        legalBalls: 13,
        overs: "2.1",
        runRate: 11.08,
        battingTeam: "India",
        bowlingTeam: "Australia",
        striker: "Rohit Sharma",
        nonStriker: "Virat Kohli",
      },
    });

    const template = extractGroundedTemplate(
      "2.1: Four for Rohit Sharma! India move to 24/1.",
      ball1
    );
    assert.equal(template, "{{OVER_BALL}}: Four for {{BATTER}}! {{TEAM}} move to {{SCORE}}.");

    // Must refuse templates that leak unparameterized run rate or extra player
    assert.equal(
      extractGroundedTemplate("2.1: Four for Rohit Sharma, run rate 11.08.", ball1),
      null
    );
    assert.equal(
      extractGroundedTemplate("2.1: Four for Rohit Sharma while Virat Kohli watches.", ball1),
      null
    );

    cache.remember(ball1, "2.1: Four for Rohit Sharma! India move to 24/1.");

    const ball2 = makeBall(10, {
      over: 3,
      ball: 4,
      batter: "Steve Smith",
      runs: 4,
      scoreboard: {
        totalRuns: 42,
        wickets: 2,
        legalBalls: 22,
        overs: "3.4",
        runRate: 11.45,
        battingTeam: "Australia",
        bowlingTeam: "India",
        striker: "Steve Smith",
        nonStriker: "Travis Head",
      },
    });

    const reused = cache.get(ball2);
    assert.ok(reused);
    assert.equal(reused.commentarySource, "reused");
    assert.notEqual(reused.commentarySource, "ai");
    assert.equal(reused.commentary, "3.4: Four for Steve Smith! Australia move to 42/2.");

    // Uncached outcome falls back deterministically, never labeled "ai"
    const dotBall = makeBall(11, { runs: 0, batterRuns: 0 });
    assert.equal(cache.get(dotBall), null);
    assert.ok(buildFallbackCommentary(dotBall).includes("Dot ball"));
  });

  it("batches queued balls, paces requests with minIntervalMs, and serves reused/fallback immediately when throttled", async () => {
    const dbBalls = new Map();
    Ball.findOneAndUpdate = (filter, update) => {
      const target = dbBalls.get(filter.seq);
      if (!target || target.commentaryStatus !== "pending") {
        return { lean: async () => null };
      }
      Object.assign(target, update.$set);
      return { lean: async () => ({ ...target }) };
    };

    const cache = new GroundedCommentaryCache();
    let clock = 1_000_000;
    let batchCalls = 0;

    const queue = new CommentaryQueue({
      batchSize: 3,
      batchWindowMs: 500,
      minIntervalMs: 60_000,
      cache,
      now: () => clock,
      quotaChecker: () => ({ allowed: true, provider: "groq" }),
      batchGenerator: async (batch) => {
        batchCalls += 1;
        const map = new Map();
        for (const ball of batch) {
          const text = `${ball.over}.${ball.ball}: Four for ${ball.batter}! ${ball.scoreboard.battingTeam} move to ${ball.scoreboard.totalRuns}/${ball.scoreboard.wickets}.`;
          cache.remember(ball, text);
          map.set(ball.seq, {
            commentary: text,
            commentarySource: "ai",
            commentaryStatus: "completed",
          });
        }
        return map;
      },
    });

    // Enqueue 3 deliveries -> triggers ONE batched AI call
    for (let seq = 1; seq <= 3; seq += 1) {
      const b = makeBall(seq);
      dbBalls.set(seq, b);
      queue.enqueue(b);
    }
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(batchCalls, 1);
    assert.equal(dbBalls.get(1).commentarySource, "ai");
    assert.equal(dbBalls.get(2).commentarySource, "ai");
    assert.equal(dbBalls.get(3).commentarySource, "ai");

    // Next ball arrives inside minIntervalMs -> served immediately from grounded cache as "reused" (0 API calls!)
    const ball4 = makeBall(4);
    dbBalls.set(4, ball4);
    queue.enqueue(ball4);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(batchCalls, 1);
    assert.equal(dbBalls.get(4).commentarySource, "reused");
    assert.equal(dbBalls.get(4).commentaryStatus, "completed");

    // Dot ball has no cached template -> served immediately as deterministic "fallback"
    const ball5 = makeBall(5, { runs: 0, batterRuns: 0 });
    dbBalls.set(5, ball5);
    queue.enqueue(ball5);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(batchCalls, 1);
    assert.equal(dbBalls.get(5).commentarySource, "fallback");

    // Key-moments mode skips routine deliveries completely
    queue.reset();
    queue.mode = "key_moments";
    const ball6 = makeBall(6, { runs: 1, batterRuns: 1 });
    dbBalls.set(6, ball6);
    queue.enqueue(ball6);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(batchCalls, 1);
    assert.equal(dbBalls.get(6).commentarySource, "fallback");
    assert.equal(queue.getStats().metrics.skippedForMode, 1);
  });

  it("exposes AI quota status safely on /api/health/details without leaking secrets", async () => {
    const client = new GroqClient({
      getConfig: makePrimaryConfig,
      getSecondaryConfig: makeSecondaryConfig,
      getBudgetConfig: () => makeBudgetConfig({ dailyRequestLimit: 100 }),
      fetchImpl: async () => mockJsonResponse('{"decision":"allow","reason":"ok"}'),
    });
    setGroqClient(client);

    await new Promise((resolve, reject) => {
      const server = app.listen(0, "127.0.0.1", async () => {
        try {
          const { port } = server.address();
          const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
          assert.deepEqual(await healthRes.json(), { status: "ok" });

          const detailsRes = await fetch(`http://127.0.0.1:${port}/api/health/details`);
          const raw = await detailsRes.text();
          const body = JSON.parse(raw);
          assert.equal(detailsRes.status, 200);
          assert.ok(body.ai?.quota?.budget);
          assert.ok(body.ai?.commentaryQueue);
          assert.equal(body.ai.quota.secondary.configured, true);
          assert.equal(raw.includes("secret-primary-key"), false);
          assert.equal(raw.includes("secret-secondary-key"), false);
          server.close(resolve);
        } catch (err) {
          server.close(() => reject(err));
        }
      });
    });
  });
});
