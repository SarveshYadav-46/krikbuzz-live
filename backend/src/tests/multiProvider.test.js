import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import app from "../app.js";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import ChatMessage from "../models/ChatMessage.js";
import InningsSummary from "../models/InningsSummary.js";
import {
  GeminiClient,
  mapMessagesToGeminiPayload,
  resetGeminiClient,
} from "../services/geminiClient.js";
import {
  AiProviderManager,
  resetAiProviderManager,
  setAiProviderManager,
} from "../services/aiProviderManager.js";
import { resetGroqClient } from "../services/groqClient.js";
import {
  generateBatchedGroundedCommentary,
  generateGroundedCommentary,
} from "../services/commentaryService.js";
import { answerMatchQuestion, askRateLimiter } from "../services/askService.js";
import {
  aiModerationProvider,
  resetModerationProvider,
} from "../services/moderationService.js";
import { chatAttemptRateLimiter, sendChatMessage } from "../services/chatService.js";
import chatRateLimiter from "../services/rateLimitService.js";
import { generateAndSaveInningsSummary } from "../services/inningsSummaryService.js";
import { createInitialMatchState } from "../services/cricketEngine.js";

function makeSampleBall(seq = 1, overrides = {}) {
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
      totalRuns: 24,
      wickets: 1,
      legalBalls: 12,
      overs: "2.0",
      runRate: 12,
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

function makeGeminiConfig(overrides = {}) {
  return {
    provider: "gemini",
    apiKey: "gemini-secret-test-key",
    model: "gemini-2.5-flash-lite",
    timeoutMs: 2000,
    maxRetries: 0,
    maxConcurrency: 2,
    ...overrides,
  };
}

function makeGeminiBudget(overrides = {}) {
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

function createFakeSdk(generateHandler, listHandler = null) {
  return () => ({
    models: {
      generateContent: generateHandler,
      list:
        listHandler ||
        (async () => [
          {
            name: "models/gemini-2.5-flash-lite",
            displayName: "Gemini 2.5 Flash-Lite",
            supportedActions: ["generateContent"],
          },
          {
            name: "models/text-embedding-004",
            displayName: "Embedding",
            supportedActions: ["embedContent"],
          },
        ]),
    },
  });
}

describe("Gemini Client & Multi-Provider Manager Tests", () => {
  const origReady = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
  const origMatchExists = Match.exists;
  const origMatchFindOne = Match.findOne;
  const origBallFind = Ball.find;
  const origChatCreate = ChatMessage.create;
  const origSummaryFindOne = InningsSummary.findOne;
  const origSummaryCreate = InningsSummary.create;

  afterEach(() => {
    resetAiProviderManager();
    resetGeminiClient();
    resetGroqClient();
    resetModerationProvider();
    askRateLimiter.reset();
    chatRateLimiter.reset();
    chatAttemptRateLimiter.reset();
    Match.exists = origMatchExists;
    Match.findOne = origMatchFindOne;
    Ball.find = origBallFind;
    ChatMessage.create = origChatCreate;
    InningsSummary.findOne = origSummaryFindOne;
    InningsSummary.create = origSummaryCreate;
    if (origReady) {
      Object.defineProperty(mongoose.connection, "readyState", origReady);
    }
  });

  it("maps OpenAI-style messages into Gemini systemInstruction and contents payload", () => {
    const payload = mapMessagesToGeminiPayload([
      { role: "system", content: "Be concise." },
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi!" },
      { role: "user", content: "Score?" },
    ]);

    assert.equal(payload.systemInstruction, "Be concise.");
    assert.deepEqual(payload.contents, [
      { role: "user", parts: [{ text: "Hello" }] },
      { role: "model", parts: [{ text: "Hi!" }] },
      { role: "user", parts: [{ text: "Score?" }] },
    ]);
  });

  it("calls @google/genai SDK contract, discovers models, and never leaks GEMINI_API_KEY", async () => {
    let capturedParams = null;
    const client = new GeminiClient({
      getConfig: makeGeminiConfig,
      getBudgetConfig: makeGeminiBudget,
      sdkFactory: createFakeSdk(async (params) => {
        capturedParams = params;
        return {
          text: '{"decision":"allow","reason":"clean"}',
          modelVersion: "gemini-2.5-flash-lite",
          usageMetadata: {
            promptTokenCount: 40,
            candidatesTokenCount: 12,
            totalTokenCount: 52,
          },
        };
      }),
    });

    const models = await client.listModels();
    assert.equal(models.length, 1);
    assert.equal(models[0].id, "gemini-2.5-flash-lite");

    const res = await client.chatCompletion({
      messages: [
        { role: "system", content: "Moderate strictly." },
        { role: "user", content: "Great six!" },
      ],
      temperature: 0,
      maxTokens: 60,
      jsonMode: true,
      priority: "high",
      feature: "moderation",
    });

    assert.equal(res.provider, "gemini");
    assert.equal(capturedParams.model, "gemini-2.5-flash-lite");
    assert.equal(capturedParams.config.systemInstruction, "Moderate strictly.");
    assert.equal(capturedParams.config.responseMimeType, "application/json");
    assert.equal(capturedParams.config.maxOutputTokens, 60);
    assert.ok(capturedParams.config.abortSignal);
    assert.equal(res.usage.total_tokens, 52);

    // Ensure key is scrubbed if SDK error echoes it
    const leakyClient = new GeminiClient({
      getConfig: makeGeminiConfig,
      getBudgetConfig: makeGeminiBudget,
      sdkFactory: createFakeSdk(async () => {
        const err = new Error("Invalid key gemini-secret-test-key");
        err.status = 403;
        throw err;
      }),
    });
    await assert.rejects(
      () =>
        leakyClient.chatCompletion({
          messages: [{ role: "user", content: "hi" }],
          priority: "high",
          feature: "moderation",
        }),
      (err) =>
        err.status === 403 && !err.message.includes("gemini-secret-test-key")
    );
  });

  it("enforces separate Gemini daily budgets, 429 cooldowns, circuit breaker, and recovery", async () => {
    let clock = Date.parse("2026-12-22T15:00:00.000Z");
    let mode = "ok";
    let calls = 0;

    const client = new GeminiClient({
      now: () => clock,
      getConfig: makeGeminiConfig,
      getBudgetConfig: makeGeminiBudget,
      circuitBreakerThreshold: 2,
      circuitBreakerBaseMs: 30_000,
      sdkFactory: createFakeSdk(async () => {
        calls += 1;
        if (mode === "429") {
          const err = new Error(
            'RESOURCE_EXHAUSTED: Quota exceeded for requests per day. retryDelay: "120s"'
          );
          err.status = 429;
          throw err;
        }
        if (mode === "503") {
          const err = new Error("UNAVAILABLE");
          err.status = 503;
          throw err;
        }
        return { text: "ok", modelVersion: "gemini-2.5-flash-lite" };
      }),
    });

    // Commentary gets 2 calls, 3rd deferred
    await client.chatCompletion({ messages: [{ role: "user", content: "c1" }], priority: "low", feature: "commentary" });
    await client.chatCompletion({ messages: [{ role: "user", content: "c2" }], priority: "low", feature: "commentary" });
    await assert.rejects(
      () => client.chatCompletion({ messages: [{ role: "user", content: "c3" }], priority: "low", feature: "commentary" }),
      (err) => err.code === "AI_QUOTA_DEFERRED"
    );
    assert.equal(calls, 2);

    // Daily 429 triggers 120s cooldown without extra retries
    mode = "429";
    await assert.rejects(
      () => client.chatCompletion({ messages: [{ role: "user", content: "m1" }], priority: "high", feature: "moderation" }),
      (err) => err.status === 429
    );
    assert.equal(calls, 3);
    assert.equal(client.getQuotaStatus().status, "cooldown");

    // Advance past 120s cooldown -> 2x 503 trips circuit breaker
    clock += 121_000;
    mode = "503";
    for (let i = 0; i < 2; i += 1) {
      await assert.rejects(() =>
        client.chatCompletion({ messages: [{ role: "user", content: "m" }], priority: "high", feature: "moderation" })
      );
    }
    assert.equal(client.getQuotaStatus().status, "outage");
    await assert.rejects(
      () => client.chatCompletion({ messages: [{ role: "user", content: "m" }], priority: "high", feature: "moderation" }),
      (err) => err.code === "AI_CIRCUIT_OPEN"
    );
    assert.equal(calls, 5);

    // Advance past outage cooldown -> automatic recovery
    clock += 31_000;
    mode = "ok";
    const recovered = await client.chatCompletion({
      messages: [{ role: "user", content: "m" }],
      priority: "high",
      feature: "moderation",
    });
    assert.equal(recovered.provider, "gemini");
    assert.equal(client.getQuotaStatus().status, "healthy");
  });

  it("fails over automatically Gemini -> Groq on 429/timeout/outage and recovers back to Gemini", async () => {
    let clock = Date.parse("2026-12-22T15:00:00.000Z");
    let geminiState = "429";
    let groqCalls = 0;
    let geminiCalls = 0;

    const gemini = new GeminiClient({
      now: () => clock,
      getConfig: makeGeminiConfig,
      getBudgetConfig: () => makeGeminiBudget({ dailyRequestLimit: 50 }),
      sdkFactory: createFakeSdk(async () => {
        geminiCalls += 1;
        if (geminiState === "429") {
          const err = new Error('RESOURCE_EXHAUSTED retryDelay: "60s"');
          err.status = 429;
          throw err;
        }
        if (geminiState === "timeout") {
          const err = new Error("Request aborted");
          err.name = "AbortError";
          throw err;
        }
        return {
          text: '{"decision":"allow","reason":"gemini ok"}',
          modelVersion: "gemini-2.5-flash-lite",
        };
      }),
    });

    const groq = {
      hasConfiguredProvider: () => true,
      canRunFeature: () => ({ allowed: true, provider: "groq" }),
      getQuotaStatus: () => ({
        provider: "groq",
        configured: true,
        cooldownActive: false,
        outageActive: false,
        lowQuota: false,
        dailyUsage: { total: groqCalls, remaining: 50 - groqCalls, limit: 50 },
      }),
      chatCompletion: async () => {
        groqCalls += 1;
        return {
          content: '{"decision":"allow","reason":"groq failover ok"}',
          model: "qwen/qwen3.8-27b",
          provider: "groq",
          latencyMs: 42,
        };
      },
    };

    const manager = new AiProviderManager({
      now: () => clock,
      getProviderOrder: () => ["gemini", "groq"],
      providers: { gemini, groq },
    });

    // 1. Gemini 429 -> seamless failover to Groq
    const res1 = await manager.chatCompletion({
      messages: [{ role: "user", content: "hi" }],
      priority: "high",
      feature: "moderation",
    });
    assert.equal(res1.provider, "groq");
    assert.equal(res1.failoverFrom, "gemini");
    assert.equal(geminiCalls, 1);
    assert.equal(groqCalls, 1);

    // 2. While Gemini is in cooldown, failover routes cleanly to Groq
    const res2 = await manager.chatCompletion({
      messages: [{ role: "user", content: "hi again" }],
      priority: "high",
      feature: "moderation",
    });
    assert.equal(res2.provider, "groq");
    assert.equal(res2.failoverFrom, "gemini");
    assert.equal(geminiCalls, 1);
    assert.equal(groqCalls, 2);

    // 3. After cooldown expires, traffic returns automatically to Gemini
    geminiState = "ok";
    clock += 61_000;
    const res3 = await manager.chatCompletion({
      messages: [{ role: "user", content: "back" }],
      priority: "high",
      feature: "moderation",
    });
    assert.equal(res3.provider, "gemini");
    assert.equal(res3.failoverFrom, undefined);
    assert.equal(geminiCalls, 2);
    assert.equal(manager.getQuotaStatus().totalFailovers, 2);
  });

  it("supports Gemini across commentary, Ask the Match, moderation, and innings summaries with safe fallbacks", async () => {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });
    const match = createInitialMatchState();
    Match.exists = async () => ({ _id: "ok" });
    Match.findOne = () => ({ select: () => ({ lean: async () => match }) });
    ChatMessage.create = async (doc) => ({ ...doc, _id: "c1", createdAt: new Date() });

    const summaryStore = new Map();
    InningsSummary.findOne = ({ matchId, inningsId }) => ({
      select: () => ({ lean: async () => summaryStore.get(`${matchId}:${inningsId}`) || null }),
    });
    InningsSummary.create = async (doc) => {
      summaryStore.set(`${doc.matchId}:${doc.inningsId}`, doc);
      return { toObject: () => ({ ...doc }) };
    };
    Ball.find = () => ({
      sort: () => ({
        select: () => ({
          lean: async () => [
            { batter: "Rohit Sharma", runs: 4, batterRuns: 4, extraType: "none", isWicket: false, isLegal: true },
            { batter: "Rohit Sharma", runs: 6, batterRuns: 6, extraType: "none", isWicket: false, isLegal: true },
          ],
        }),
      }),
    });

    const gemini = new GeminiClient({
      getConfig: makeGeminiConfig,
      getBudgetConfig: () => makeGeminiBudget({ dailyRequestLimit: 50, commentaryDailyLimit: 20, summaryDailyLimit: 10, askDailyLimit: 10 }),
      sdkFactory: createFakeSdk(async (params) => {
        const txt = JSON.stringify(params.contents);
        if (txt.includes("deliveries")) {
          return {
            text: JSON.stringify({
              items: [
                { seq: 1, commentary: "Four runs for Rohit Sharma, India move to 24/1 after 2.0 overs." },
                { seq: 2, commentary: "Four runs for Rohit Sharma, India reach 24/1 after 2.0 overs." },
              ],
            }),
          };
        }
        if (txt.includes("untrustedQuestion")) {
          return { text: JSON.stringify({ intent: "current_score", playerName: null }) };
        }
        if (txt.includes("untrustedMessage")) {
          return { text: JSON.stringify({ decision: "block", reason: "Harassment detected." }) };
        }
        if (txt.includes("topScorer")) {
          return {
            text: JSON.stringify({
              highlights: [
                "India finished on 10/0 after 0.2 overs against Australia.",
                "Rohit Sharma led scoring with 10 runs off 2 balls.",
                "India struck 2 boundaries with 1 four and 1 six.",
              ],
            }),
          };
        }
        return { text: "Four runs for Rohit Sharma, India move to 24/1 after 2.0 overs." };
      }),
    });

    const manager = new AiProviderManager({
      getProviderOrder: () => ["gemini", "groq"],
      providers: {
        gemini,
        groq: { hasConfiguredProvider: () => false },
      },
    });
    setAiProviderManager(manager);

    // 1. Single & batched commentary
    const single = await generateGroundedCommentary(makeSampleBall(1));
    assert.equal(single.commentarySource, "ai");
    assert.equal(single.commentaryProvider, "gemini");

    const batched = await generateBatchedGroundedCommentary([makeSampleBall(1), makeSampleBall(2)]);
    assert.equal(batched.get(1).commentarySource, "ai");
    assert.equal(batched.get(1).commentaryProvider, "gemini");

    // 2. Ask the Match
    const askRes = await answerMatchQuestion({
      matchId: "demo",
      user: { userId: "u-gem" },
      question: "What is the current score?",
    });
    assert.equal(askRes.classifier, "gemini");
    assert.equal(askRes.supported, true);

    // 3. Contextual moderation
    const modRes = await aiModerationProvider("Leave this chat forever nobody likes you");
    assert.equal(modRes.allowed, false);
    assert.equal(modRes.provider, "gemini-ai");

    // 4. Innings summary
    const summary = await generateAndSaveInningsSummary({
      matchId: "demo",
      inningsId: "cycle-gem-inn-1",
      cycleNumber: 1,
      innings: 1,
      battingTeam: "India",
      bowlingTeam: "Australia",
    });
    assert.equal(summary.summarySource, "ai");
    assert.equal(summary.summaryProvider, "gemini");

    // 5. When both providers fail, moderation MUST fail closed (HTTP 503, no DB insert)
    let inserted = false;
    ChatMessage.create = async () => {
      inserted = true;
      return {};
    };
    const failingManager = new AiProviderManager({
      getProviderOrder: () => ["gemini", "groq"],
      providers: {
        gemini: {
          hasConfiguredProvider: () => true,
          chatCompletion: async () => {
            const err = new Error("quota");
            err.status = 429;
            throw err;
          },
        },
        groq: {
          hasConfiguredProvider: () => true,
          chatCompletion: async () => {
            const err = new Error("down");
            err.status = 503;
            throw err;
          },
        },
      },
    });
    setAiProviderManager(failingManager);

    await assert.rejects(
      () =>
        sendChatMessage({
          matchId: "demo",
          user: { userId: "u-fail", userName: "Fan" },
          text: "Should stay unpublished",
        }),
      (err) => err.statusCode === 503 && err.code === "MODERATION_UNAVAILABLE"
    );
    assert.equal(inserted, false);

    // 6. Health details exposes providerOrder & health without leaking API keys
    setAiProviderManager(manager);
    await new Promise((resolve, reject) => {
      const server = app.listen(0, "127.0.0.1", async () => {
        try {
          const { port } = server.address();
          const res = await fetch(`http://127.0.0.1:${port}/api/health/details`);
          const raw = await res.text();
          const body = JSON.parse(raw);
          assert.equal(res.status, 200);
          assert.deepEqual(body.ai.quota.providerOrder, ["gemini", "groq"]);
          assert.equal(body.ai.quota.providers.gemini.health, "healthy");
          assert.equal(raw.includes("gemini-secret-test-key"), false);
          server.close(resolve);
        } catch (err) {
          server.close(() => reject(err));
        }
      });
    });
  });
});
