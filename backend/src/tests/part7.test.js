import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import Ball from "../models/Ball.js";
import InningsSummary from "../models/InningsSummary.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import {
  GroqClient,
  resetGroqClient,
  setGroqClient,
} from "../services/groqClient.js";
import {
  generateBatchedGroundedCommentary,
  validateCommentary,
} from "../services/commentaryService.js";
import {
  buildFallbackHighlights,
  computeInningsStats,
  extractJsonObject,
  generateAndSaveInningsSummary,
  validateSummaryHighlights,
} from "../services/inningsSummaryService.js";

describe("Part 7 AI Reliability, Priority Queue & Innings Summary Tests", () => {
  const origBallFind = Ball.find;
  const origSummaryFindOne = InningsSummary.findOne;
  const origSummaryCreate = InningsSummary.create;

  afterEach(() => {
    resetGroqClient();
    Ball.find = origBallFind;
    InningsSummary.findOne = origSummaryFindOne;
    InningsSummary.create = origSummaryCreate;
  });

  it("blocks misleading lead/margin, duck, and wrong first-ball commentary claims", () => {
    const ball = {
      matchId: "demo",
      seq: 15,
      over: 2,
      ball: 3,
      batter: "Mitchell Marsh",
      runs: 2,
      batterRuns: 2,
      extraType: "none",
      isWicket: false,
      isLegal: true,
      scoreboard: {
        totalRuns: 30,
        wickets: 1,
        legalBalls: 15,
        overs: "2.3",
        runRate: 12,
        battingTeam: "Australia",
        bowlingTeam: "India",
        striker: "Mitchell Marsh",
        nonStriker: "Travis Head",
      },
    };

    assert.equal(
      validateCommentary("Australia lead by 30 for 1 at 2.3 overs.", ball).valid,
      false
    );
    assert.equal(
      validateCommentary("Australia lead India by 30 runs at 2.3 overs.", ball).valid,
      false
    );
    assert.equal(
      validateCommentary("Australia trail India by 10 runs.", ball).valid,
      false
    );
    assert.equal(
      validateCommentary("Mitchell Marsh is out for a duck.", ball).valid,
      false
    );
    assert.equal(
      validateCommentary("Mitchell Marsh hits 2 runs off the first ball.", ball).valid,
      false
    );
    assert.equal(
      validateCommentary(
        "Mitchell Marsh takes 2 runs, moving Australia to 30/1 after 2.3 overs.",
        ball
      ).valid,
      true
    );

    const wicketBall = {
      ...ball,
      seq: 16,
      over: 11,
      ball: 2,
      batter: "Shubman Gill",
      runs: 0,
      batterRuns: 0,
      isWicket: true,
      scoreboard: {
        ...ball.scoreboard,
        totalRuns: 104,
        wickets: 3,
        legalBalls: 68,
        overs: "11.2",
        battingTeam: "India",
        bowlingTeam: "Australia",
        striker: "KL Rahul",
        nonStriker: "Suryakumar Yadav",
      },
    };
    assert.equal(
      validateCommentary(
        "Shubman Gill is dismissed without scoring, reducing India to 104/3.",
        wicketBall
      ).valid,
      false
    );
    assert.equal(
      validateCommentary(
        "Shubman Gill is out for zero as India move to 104/3.",
        wicketBall
      ).valid,
      false
    );
    assert.equal(
      validateCommentary(
        "Wicket! Shubman Gill is dismissed on 11.2, leaving India at 104/3.",
        wicketBall
      ).valid,
      true
    );
  });

  it("schedules high-priority moderation/ask calls ahead of low-priority commentary", async () => {
    const order = [];
    const client = new GroqClient({
      getConfig: () => ({
        apiKey: "test-key",
        model: "test-model",
        baseUrl: "https://example.invalid",
        timeoutMs: 5000,
        maxRetries: 0,
        maxConcurrency: 1,
      }),
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        const tag = body.messages[0].content;
        order.push(tag);
        await new Promise((r) => setTimeout(r, tag === "blocker" ? 40 : 5));
        return {
          ok: true,
          headers: { get: () => null },
          json: async () => ({
            choices: [{ message: { content: "ok" } }],
            model: "test-model",
          }),
        };
      },
    });

    const p0 = client.chatCompletion({
      messages: [{ role: "user", content: "blocker" }],
      priority: "normal",
    });
    const pLow = client.chatCompletion({
      messages: [{ role: "user", content: "commentary-low" }],
      priority: "low",
    });
    const pHigh = client.chatCompletion({
      messages: [{ role: "user", content: "moderation-high" }],
      priority: "high",
    });

    await Promise.all([p0, pLow, pHigh]);
    assert.deepEqual(order, ["blocker", "moderation-high", "commentary-low"]);
  });

  it("computes accurate innings stats and validates exactly 3 grounded highlights", () => {
    const balls = [
      { batter: "Rohit Sharma", runs: 4, batterRuns: 4, extraType: "none", isWicket: false, isLegal: true },
      { batter: "Rohit Sharma", runs: 1, batterRuns: 0, extraType: "wide", isWicket: false, isLegal: false },
      { batter: "Rohit Sharma", runs: 6, batterRuns: 6, extraType: "none", isWicket: false, isLegal: true },
      { batter: "Virat Kohli", runs: 2, batterRuns: 2, extraType: "none", isWicket: false, isLegal: true },
      { batter: "Virat Kohli", runs: 0, batterRuns: 0, extraType: "none", isWicket: true, isLegal: true },
    ];

    const stats = computeInningsStats(balls);
    assert.equal(stats.totalRuns, 13);
    assert.equal(stats.wickets, 1);
    assert.equal(stats.legalBalls, 4);
    assert.equal(stats.overs, "0.4");
    assert.equal(stats.fours, 1);
    assert.equal(stats.sixes, 1);
    assert.equal(stats.extrasRuns, 1);
    assert.equal(stats.wides, 1);
    assert.equal(stats.topScorer.name, "Rohit Sharma");
    assert.equal(stats.topScorer.runs, 10);

    const fallback = buildFallbackHighlights({
      battingTeam: "India",
      bowlingTeam: "Australia",
      stats,
    });
    assert.equal(fallback.length, 3);
    assert.equal(validateSummaryHighlights(fallback, stats), true);

    // Reject wrong count or invented numbers
    assert.equal(validateSummaryHighlights(["only one line"], stats), false);
    assert.equal(
      validateSummaryHighlights(
        [
          "India scored 99/1 in 0.4 overs.",
          "Top scorer Rohit Sharma made 10 runs.",
          "Two boundaries were recorded.",
        ],
        stats
      ),
      false
    );
  });

  it("persists innings summary once per inningsId and broadcasts innings_summary event", async () => {
    const store = new Map();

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

    InningsSummary.findOne = ({ matchId, inningsId }) => ({
      select: () => ({
        lean: async () => store.get(`${matchId}:${inningsId}`) || null,
      }),
    });

    InningsSummary.create = async (doc) => {
      const key = `${doc.matchId}:${doc.inningsId}`;
      if (store.has(key)) {
        const err = new Error("Duplicate summary");
        err.code = 11000;
        throw err;
      }
      store.set(key, doc);
      return { toObject: () => ({ ...doc }) };
    };

    setGroqClient({
      chatCompletion: async () => ({
        content: JSON.stringify({
          highlights: [
            "India finished on 10/0 after 0.2 overs against Australia.",
            "Rohit Sharma led scoring with 10 runs off 2 balls.",
            "India struck 2 boundaries with 1 four and 1 six.",
          ],
        }),
      }),
    });

    const emitted = [];
    const listener = (payload) => emitted.push(payload);
    eventBus.on(EVENTS.INNINGS_SUMMARY, listener);

    const first = await generateAndSaveInningsSummary({
      matchId: "demo",
      inningsId: "cycle-5-inn-1",
      cycleNumber: 5,
      innings: 1,
      battingTeam: "India",
      bowlingTeam: "Australia",
    });

    const second = await generateAndSaveInningsSummary({
      matchId: "demo",
      inningsId: "cycle-5-inn-1",
      cycleNumber: 5,
      innings: 1,
      battingTeam: "India",
      bowlingTeam: "Australia",
    });

    eventBus.off(EVENTS.INNINGS_SUMMARY, listener);

    assert.ok(first);
    assert.equal(first.summarySource, "ai");
    assert.equal(first.highlights.length, 3);
    assert.equal(second, null); // duplicate prevented
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].type, "innings_summary");
  });

  it("defers low-priority commentary calls when Groq quota is low while keeping high-priority active", async () => {
    let calls = 0;
    const client = new GroqClient({
      getConfig: () => ({
        apiKey: "test-key",
        model: "test-model",
        baseUrl: "https://example.invalid",
        timeoutMs: 5000,
        maxRetries: 0,
        maxConcurrency: 2,
      }),
      fetchImpl: async () => {
        calls += 1;
        return {
          ok: true,
          headers: {
            get: (name) => {
              if (name === "x-ratelimit-remaining-requests") return "1";
              if (name === "x-ratelimit-remaining-tokens") return "150";
              return null;
            },
          },
          json: async () => ({
            choices: [{ message: { content: "ok" } }],
            model: "test-model",
          }),
        };
      },
    });

    // First call records low remaining quota headers
    await client.chatCompletion({
      messages: [{ role: "user", content: "initial" }],
      priority: "high",
    });
    assert.equal(client.isLowQuota(), true);

    // Low-priority commentary call must be deferred without hitting Groq
    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "commentary" }],
          priority: "low",
        }),
      (err) => err.code === "AI_QUOTA_DEFERRED"
    );
    assert.equal(calls, 1);

    // High-priority moderation/ask call still succeeds
    const res = await client.chatCompletion({
      messages: [{ role: "user", content: "moderation" }],
      priority: "high",
    });
    assert.equal(res.content, "ok");
    assert.equal(calls, 2);
  });

  it("batches multiple deliveries in one AI request and validates each line independently", async () => {
    let apiCalls = 0;
    const balls = [
      {
        matchId: "demo",
        seq: 21,
        over: 3,
        ball: 3,
        batter: "Rohit Sharma",
        runs: 4,
        batterRuns: 4,
        extraType: "none",
        isWicket: false,
        isLegal: true,
        scoreboard: {
          totalRuns: 34,
          wickets: 1,
          legalBalls: 21,
          overs: "3.3",
          runRate: 9.71,
          battingTeam: "India",
          bowlingTeam: "Australia",
          striker: "Rohit Sharma",
          nonStriker: "Virat Kohli",
        },
      },
      {
        matchId: "demo",
        seq: 22,
        over: 3,
        ball: 4,
        batter: "Rohit Sharma",
        runs: 0,
        batterRuns: 0,
        extraType: "none",
        isWicket: false,
        isLegal: true,
        scoreboard: {
          totalRuns: 34,
          wickets: 1,
          legalBalls: 22,
          overs: "3.4",
          runRate: 9.27,
          battingTeam: "India",
          bowlingTeam: "Australia",
          striker: "Rohit Sharma",
          nonStriker: "Virat Kohli",
        },
      },
    ];

    setGroqClient({
      chatCompletion: async () => {
        apiCalls += 1;
        return {
          content: JSON.stringify({
            items: [
              {
                seq: 21,
                commentary: "Rohit Sharma hits 4 runs, India reach 34/1 in 3.3 overs.",
              },
              {
                // Intentionally misleading "lead by" -> must be rejected and marked fallback!
                seq: 22,
                commentary: "India lead by 34 runs after a dot ball.",
              },
            ],
          }),
        };
      },
    });

    const resultMap = await generateBatchedGroundedCommentary(balls);
    assert.equal(apiCalls, 1);
    assert.equal(resultMap.get(21).commentarySource, "ai");
    assert.equal(resultMap.get(22).commentarySource, "fallback");
    assert.ok(resultMap.get(22).commentary.includes("3.4"));
  });

  it("extracts JSON cleanly from fenced or <think>-wrapped model outputs", () => {
    const parsed = extractJsonObject(
      '<think>internal reasoning</think>\n```json\n{"highlights":["a","b","c"]}\n```'
    );
    assert.deepEqual(parsed, { highlights: ["a", "b", "c"] });
  });

  it("does not retry low-priority calls on 429 and respects maxRetries override", async () => {
    let attempts = 0;
    const client = new GroqClient({
      getConfig: () => ({
        apiKey: "test-key",
        model: "test-model",
        baseUrl: "https://example.invalid",
        timeoutMs: 2000,
        maxRetries: 2,
        maxConcurrency: 2,
      }),
      fetchImpl: async () => {
        attempts += 1;
        return {
          ok: false,
          status: 429,
          headers: { get: (name) => (name === "retry-after" ? "1" : null) },
        };
      },
    });

    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "commentary" }],
          priority: "low",
        }),
      (err) => err.code === "GROQ_HTTP_429"
    );
    assert.equal(attempts, 1);

    // Override maxRetries: 0 for fast high-priority Ask fallback
    attempts = 0;
    client.cooldownUntilMs = 0;
    await assert.rejects(
      () =>
        client.chatCompletion({
          messages: [{ role: "user", content: "ask" }],
          priority: "high",
          maxRetries: 0,
        }),
      (err) => err.code === "GROQ_HTTP_429"
    );
    assert.equal(attempts, 1);
  });
});
