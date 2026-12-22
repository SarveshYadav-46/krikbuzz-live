import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { WebSocket } from "ws";
import app from "../app.js";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import Prediction from "../models/Prediction.js";
import User from "../models/User.js";
import { signAuthToken } from "../middleware/authMiddleware.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import { attachWebSocketServer } from "../websocket/wsServer.js";
import {
  calculateOverRuns,
  calculatePredictionPoints,
  getBucketForRuns,
  rankLeaderboardRows,
} from "../services/predictionScoring.js";
import {
  getPredictionWindow,
  handlePostDelivery,
  reconcilePendingPredictions,
  resolvePredictionEligibility,
  scoreCompletedOver,
  submitPrediction,
} from "../services/predictionService.js";
import { createInitialMatchState } from "../services/cricketEngine.js";

function makeFakeSession() {
  let inTx = false;
  return {
    startTransaction: () => {
      inTx = true;
    },
    commitTransaction: async () => {
      inTx = false;
    },
    abortTransaction: async () => {
      inTx = false;
    },
    endSession: async () => {
      inTx = false;
    },
    inTransaction: () => inTx,
  };
}

function makeQuery(result) {
  const q = {
    session: () => q,
    select: () => q,
    sort: () => q,
    lean: async () => result,
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return q;
}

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

describe("Prediction Scoring & Leaderboard Pure Tests", () => {
  it("maps runs to buckets and scores exact (10), adjacent (3), and non-adjacent (0)", () => {
    assert.equal(getBucketForRuns(0), "0-5");
    assert.equal(getBucketForRuns(5), "0-5");
    assert.equal(getBucketForRuns(6), "6-10");
    assert.equal(getBucketForRuns(10), "6-10");
    assert.equal(getBucketForRuns(11), "11+");
    assert.equal(getBucketForRuns(18), "11+");

    // Example 1: Over produces 8 runs ("6-10")
    assert.deepEqual(calculatePredictionPoints("6-10", 8), {
      actualRuns: 8,
      actualBucket: "6-10",
      points: 10,
    });
    assert.deepEqual(calculatePredictionPoints("0-5", 8), {
      actualRuns: 8,
      actualBucket: "6-10",
      points: 3,
    });
    assert.deepEqual(calculatePredictionPoints("11+", 8), {
      actualRuns: 8,
      actualBucket: "6-10",
      points: 3,
    });

    // Example 2: Over produces 12 runs ("11+")
    assert.deepEqual(calculatePredictionPoints("11+", 12), {
      actualRuns: 12,
      actualBucket: "11+",
      points: 10,
    });
    assert.deepEqual(calculatePredictionPoints("6-10", 12), {
      actualRuns: 12,
      actualBucket: "11+",
      points: 3,
    });
    assert.deepEqual(calculatePredictionPoints("0-5", 12), {
      actualRuns: 12,
      actualBucket: "11+",
      points: 0,
    });
  });

  it("includes wides and no-balls when calculating total over runs", () => {
    const balls = [
      { runs: 1, extraType: "wide", isLegal: false },
      { runs: 1, extraType: "no-ball", isLegal: false },
      { runs: 4, extraType: "none", isLegal: true },
      { runs: 2, extraType: "none", isLegal: true },
    ];
    assert.equal(calculateOverRuns(balls), 8);
  });

  it("ranks leaderboard descending by points with consistent tie handling", () => {
    const ranked = rankLeaderboardRows([
      { userId: "u3", userName: "Rohan", totalPredictions: 3, correctPredictions: 0, totalPoints: 6 },
      { userId: "u2", userName: "Priya", totalPredictions: 2, correctPredictions: 1, totalPoints: 13 },
      { userId: "u1", userName: "Arjun", totalPredictions: 2, correctPredictions: 1, totalPoints: 13 },
      { userId: "u4", userName: "Meera", totalPredictions: 1, correctPredictions: 0, totalPoints: 0 },
    ]);

    assert.equal(ranked[0].rank, 1);
    assert.equal(ranked[1].rank, 1);
    assert.equal(ranked[2].rank, 3);
    assert.equal(ranked[3].rank, 4);
    assert.equal(ranked[0].userName, "Arjun");
    assert.equal(ranked[1].userName, "Priya");
    assert.equal(ranked[2].totalPoints, 6);
  });
});

describe("Prediction Locking, Race Conditions, Scoring & API Tests", () => {
  const originalReadyStateDesc = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    "readyState"
  );
  const originalNodeEnv = process.env.NODE_ENV;
  const origStartSession = mongoose.startSession;
  const origMatchFindOne = Match.findOne;
  const origMatchFindOneAndUpdate = Match.findOneAndUpdate;
  const origMatchExists = Match.exists;
  const origBallFindOne = Ball.findOne;
  const origBallFind = Ball.find;
  const origBallCount = Ball.countDocuments;
  const origPredFindOne = Prediction.findOne;
  const origPredFind = Prediction.find;
  const origPredCreate = Prediction.create;
  const origPredFindOneAndUpdate = Prediction.findOneAndUpdate;
  const origPredAggregate = Prediction.aggregate;
  const origUserFindById = User.findById;
  const originalJwtSecret = process.env.JWT_SECRET;
  const testFanUser = {
    _id: "507f1f77bcf86cd799439011",
    name: "Demo Fan 1",
    email: "fan1@test.local",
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
    mongoose.startSession = origStartSession;
    Match.findOne = origMatchFindOne;
    Match.findOneAndUpdate = origMatchFindOneAndUpdate;
    Match.exists = origMatchExists;
    Ball.findOne = origBallFindOne;
    Ball.find = origBallFind;
    Ball.countDocuments = origBallCount;
    Prediction.findOne = origPredFindOne;
    Prediction.find = origPredFind;
    Prediction.create = origPredCreate;
    Prediction.findOneAndUpdate = origPredFindOneAndUpdate;
    Prediction.aggregate = origPredAggregate;
    User.findById = origUserFindById;
    if (originalReadyStateDesc) {
      Object.defineProperty(
        mongoose.connection,
        "readyState",
        originalReadyStateDesc
      );
    }
  });

  function setupDbState({ match, balls = [], predictions = [] }) {
    process.env.JWT_SECRET = "test-jwt-secret-key-must-be-at-least-32-chars-long";
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });
    mongoose.startSession = async () => makeFakeSession();
    User.findById = (id) =>
      makeQuery(String(id) === testFanUser._id ? { ...testFanUser } : null);

    const state = { match: { ...match }, balls: [...balls], predictions: [...predictions] };

    Match.exists = async ({ matchId }) => (matchId === state.match.matchId ? { _id: "m1" } : null);
    Match.findOne = ({ matchId }) => makeQuery(matchId === state.match.matchId ? state.match : null);
    Match.findOneAndUpdate = ({ matchId }, update) => {
      if (matchId !== state.match.matchId) return makeQuery(null);
      if (update?.$inc?.predictionRevision) {
        state.match.predictionRevision =
          (state.match.predictionRevision || 0) + update.$inc.predictionRevision;
      }
      return makeQuery({ ...state.match });
    };

    Ball.findOne = (query) => {
      const found = state.balls.find(
        (b) =>
          b.matchId === query.matchId &&
          b.inningsId === query.inningsId &&
          b.over === query.over
      );
      return makeQuery(found || null);
    };
    Ball.find = (query) => {
      const list = state.balls.filter(
        (b) =>
          b.matchId === query.matchId &&
          b.inningsId === query.inningsId &&
          b.over === query.over
      );
      return makeQuery(list);
    };
    Ball.countDocuments = async (query) =>
      state.balls.filter(
        (b) =>
          b.matchId === query.matchId &&
          b.inningsId === query.inningsId &&
          b.over === query.over
      ).length;

    Prediction.findOne = (query) => {
      const found = state.predictions.find(
        (p) =>
          p.userId === query.userId &&
          p.matchId === query.matchId &&
          p.inningsId === query.inningsId &&
          p.over === query.over
      );
      return makeQuery(found || null);
    };
    Prediction.find = (query) => {
      const list = state.predictions.filter((p) => {
        if (query.matchId && p.matchId !== query.matchId) return false;
        if (query.inningsId && p.inningsId !== query.inningsId) return false;
        if (query.over !== undefined && p.over !== query.over) return false;
        if (query.status && p.status !== query.status) return false;
        if (query.userId && p.userId !== query.userId) return false;
        return true;
      });
      return makeQuery(list);
    };
    Prediction.create = async ([doc]) => {
      const dup = state.predictions.find(
        (p) =>
          p.userId === doc.userId &&
          p.matchId === doc.matchId &&
          p.inningsId === doc.inningsId &&
          p.over === doc.over
      );
      if (dup) {
        const err = new Error("Duplicate key");
        err.code = 11000;
        throw err;
      }
      const created = {
        ...doc,
        _id: `pred-${state.predictions.length + 1}`,
        toObject() {
          return { ...created };
        },
      };
      state.predictions.push(created);
      return [created];
    };
    Prediction.findOneAndUpdate = (filter, update) => {
      const target = state.predictions.find(
        (p) => String(p._id) === String(filter._id) && (!filter.status || p.status === filter.status)
      );
      if (!target) return makeQuery(null);
      Object.assign(target, update.$set);
      return makeQuery({ ...target });
    };
    Prediction.aggregate = async (pipeline) => {
      const matchStage = pipeline[0]?.$match || {};
      const filtered = state.predictions.filter((p) => {
        if (matchStage.matchId && p.matchId !== matchStage.matchId) return false;
        if (matchStage.status && p.status !== matchStage.status) return false;
        return true;
      });
      if (pipeline[1]?.$group?._id?.inningsId) {
        const seen = new Map();
        for (const p of filtered) {
          const key = `${p.inningsId}:${p.over}`;
          if (!seen.has(key)) {
            seen.set(key, {
              _id: { inningsId: p.inningsId, innings: p.innings, over: p.over },
            });
          }
        }
        return Array.from(seen.values());
      }
      const byUser = new Map();
      for (const p of filtered) {
        if (!byUser.has(p.userId)) {
          byUser.set(p.userId, {
            _id: p.userId,
            userId: p.userId,
            userName: p.userName,
            totalPredictions: 0,
            correctPredictions: 0,
            totalPoints: 0,
          });
        }
        const agg = byUser.get(p.userId);
        agg.totalPredictions += 1;
        if (p.status === "scored") {
          agg.totalPoints += p.points;
          if (p.points === 10) agg.correctPredictions += 1;
        }
      }
      return Array.from(byUser.values());
    };

    return state;
  }

  it("enforces successful submission, ignores spoofed userId, rejects duplicates/invalid/late", async () => {
    const match = createInitialMatchState({ lastSeq: 30 });
    match.legalBalls = 30; // upcoming over = 5 (0-indexed)
    setupDbState({ match });

    await withServer(async (baseUrl) => {
      const authHeaders = makeFanHeaders();
      // Valid submission using exact API contract {"innings":1,"over":5,"bucket":"6-10"}
      const okRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          userId: "spoofed-hacker-id",
          innings: 1,
          over: 5,
          bucket: "6-10",
        }),
      });
      const okBody = await okRes.json();
      assert.equal(okRes.status, 201);
      assert.equal(okBody.prediction.userId, testFanUser._id);
      assert.equal(okBody.prediction.over, 5);
      assert.equal(okBody.prediction.bucket, "6-10");
      assert.equal(okBody.prediction.status, "pending");

      // Duplicate prediction rejected with 409
      const dupRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ innings: 1, over: 5, bucket: "11+" }),
      });
      assert.equal(dupRes.status, 409);

      // Invalid bucket rejected with 400
      const badBucketRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ innings: 1, over: 5, bucket: "99+" }),
      });
      assert.equal(badBucketRes.status, 400);

      // Past/late over rejected with 409
      const lateRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ innings: 1, over: 4, bucket: "0-5" }),
      });
      assert.equal(lateRes.status, 409);
    });
  });

  it("disables temporary dev identities when NODE_ENV=production", async () => {
    const match = createInitialMatchState();
    setupDbState({ match });
    process.env.NODE_ENV = "production";

    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-dev-session": "dev-session-1",
        },
        body: JSON.stringify({ innings: 1, over: 0, bucket: "6-10" }),
      });
      assert.equal(res.status, 401);
    });
  });

  it("locks prediction window immediately after opening wide or no-ball", async () => {
    const match = createInitialMatchState({ legalBalls: 0, lastSeq: 0 });
    const state = setupDbState({ match });

    // Simulate opening wide ball (legalBalls stays 0!)
    state.balls.push({
      matchId: "demo",
      inningsId: match.inningsId,
      over: 0,
      ball: 0,
      seq: 1,
      runs: 1,
      extraType: "wide",
      isLegal: false,
    });

    await assert.rejects(
      () =>
        submitPrediction({
          matchId: "demo",
          user: { userId: "dev-user-1", userName: "Demo Fan 1" },
          innings: 1,
          over: 0,
          bucket: "6-10",
        }),
      (err) => err.statusCode === 409 && err.code === "OVER_LOCKED"
    );

    // Swap to no-ball on over 1
    state.match.legalBalls = 6;
    state.balls.push({
      matchId: "demo",
      inningsId: match.inningsId,
      over: 1,
      ball: 0,
      seq: 2,
      runs: 1,
      extraType: "no-ball",
      isLegal: false,
    });

    await assert.rejects(
      () =>
        submitPrediction({
          matchId: "demo",
          user: { userId: "dev-user-1", userName: "Demo Fan 1" },
          innings: 1,
          over: 1,
          bucket: "0-5",
        }),
      (err) => err.statusCode === 409 && err.code === "OVER_LOCKED"
    );
  });

  it("retries on WriteConflict and rejects if first delivery won the race", async () => {
    const match = createInitialMatchState({ legalBalls: 0 });
    const state = setupDbState({ match });

    let calls = 0;
    const origUpdate = Match.findOneAndUpdate;
    Match.findOneAndUpdate = (...args) => {
      calls += 1;
      if (calls === 1) {
        // First attempt hits WriteConflict because simulator committed ball 1 first
        state.balls.push({
          matchId: "demo",
          inningsId: match.inningsId,
          over: 0,
          ball: 1,
          seq: 1,
          runs: 4,
          extraType: "none",
          isLegal: true,
        });
        const conflict = new Error("WriteConflict");
        conflict.code = 112;
        conflict.errorLabels = ["TransientTransactionError"];
        throw conflict;
      }
      return origUpdate(...args);
    };

    await assert.rejects(
      () =>
        submitPrediction({
          matchId: "demo",
          user: { userId: "dev-user-1", userName: "Demo Fan 1" },
          innings: 1,
          over: 0,
          bucket: "6-10",
        }),
      (err) => err.statusCode === 409 && err.code === "OVER_LOCKED"
    );
    assert.equal(calls, 2);
  });

  it("scores completed overs exactly once and handles duplicate scoring calls safely", async () => {
    const match = createInitialMatchState({ lastSeq: 6 });
    match.legalBalls = 6;
    const state = setupDbState({
      match,
      balls: [
        { matchId: "demo", inningsId: "cycle-1-inn-1", over: 0, runs: 1, isLegal: false, extraType: "wide" },
        { matchId: "demo", inningsId: "cycle-1-inn-1", over: 0, runs: 4, isLegal: true, extraType: "none" },
        { matchId: "demo", inningsId: "cycle-1-inn-1", over: 0, runs: 2, isLegal: true, extraType: "none" },
        { matchId: "demo", inningsId: "cycle-1-inn-1", over: 0, runs: 1, isLegal: true, extraType: "none" },
      ], // total = 8 -> "6-10"
      predictions: [
        { _id: "p1", userId: "u1", userName: "Arjun", matchId: "demo", inningsId: "cycle-1-inn-1", innings: 1, over: 0, bucket: "6-10", points: 0, status: "pending" },
        { _id: "p2", userId: "u2", userName: "Priya", matchId: "demo", inningsId: "cycle-1-inn-1", innings: 1, over: 0, bucket: "0-5", points: 0, status: "pending" },
      ],
    });

    const first = await scoreCompletedOver({
      matchId: "demo",
      inningsId: "cycle-1-inn-1",
      innings: 1,
      over: 0,
    });
    assert.equal(first.scoredCount, 2);
    assert.equal(first.actualRuns, 8);
    assert.equal(first.actualBucket, "6-10");
    assert.equal(state.predictions[0].points, 10);
    assert.equal(state.predictions[1].points, 3);

    // Second scoring call must be a no-op (score exactly once)
    const second = await scoreCompletedOver({
      matchId: "demo",
      inningsId: "cycle-1-inn-1",
      innings: 1,
      over: 0,
    });
    assert.equal(second.scoredCount, 0);
  });

  it("scores incomplete over on innings rollover and reconciles orphaned predictions after restart", async () => {
    const match = createInitialMatchState({ lastSeq: 60 });
    match.innings = 2;
    match.legalBalls = 0;
    match.inningsId = "cycle-1-inn-2";
    const state = setupDbState({
      match,
      balls: [
        { matchId: "demo", inningsId: "cycle-1-inn-1", over: 9, runs: 6, isLegal: true, extraType: "none" },
        { matchId: "demo", inningsId: "cycle-1-inn-1", over: 9, runs: 6, isLegal: true, extraType: "none" },
      ], // incomplete over ended at 12 runs -> "11+"
      predictions: [
        { _id: "orphan-1", userId: "u1", userName: "Arjun", matchId: "demo", inningsId: "cycle-1-inn-1", innings: 1, over: 9, bucket: "11+", points: 0, status: "pending" },
      ],
    });

    const reconciled = await reconcilePendingPredictions("demo");
    assert.equal(reconciled, 1);
    assert.equal(state.predictions[0].status, "scored");
    assert.equal(state.predictions[0].actualRuns, 12);
    assert.equal(state.predictions[0].points, 10);

    // Verify handlePostDelivery triggers scoring on innings_changed transition
    state.predictions.push({
      _id: "rollover-1",
      userId: "u2",
      userName: "Priya",
      matchId: "demo",
      inningsId: "cycle-1-inn-2",
      innings: 2,
      over: 0,
      bucket: "0-5",
      points: 0,
      status: "pending",
    });
    state.balls.push({
      matchId: "demo",
      inningsId: "cycle-1-inn-2",
      over: 0,
      runs: 2,
      isLegal: true,
      extraType: "none",
    });

    await handlePostDelivery({
      matchId: "demo",
      ball: {
        seq: 61,
        inningsId: "cycle-1-inn-2",
        innings: 2,
        over: 0,
        isLegal: true,
        scoreboard: { legalBalls: 1 },
      },
      transition: "innings_changed",
    });

    const scoredRollover = state.predictions.find((p) => p._id === "rollover-1");
    assert.equal(scoredRollover.status, "scored");
    assert.equal(scoredRollover.points, 10);
  });

  it("resolves upcoming-over eligibility cleanly across overs, final over, and innings transitions", () => {
    const startMatch = createInitialMatchState();
    startMatch.legalBalls = 0;

    // Before ball 1 of over 0 -> over 0 is open
    const beforeBall1 = resolvePredictionEligibility(startMatch, []);
    assert.equal(beforeBall1.status, "open");
    assert.equal(beforeBall1.eligibleOver, 0);
    assert.equal(beforeBall1.currentOverStarted, false);

    // After opening wide of over 0 -> over 0 locks, upcoming over 1 opens
    const afterWide = resolvePredictionEligibility(startMatch, [
      { seq: 1, isLegal: false, extraType: "wide" },
    ]);
    assert.equal(afterWide.status, "open");
    assert.equal(afterWide.currentOver, 0);
    assert.equal(afterWide.currentOverStarted, true);
    assert.equal(afterWide.eligibleOver, 1);

    // During final over (over 19) after ball 1 -> locked (no over 20)
    const finalOverMatch = createInitialMatchState();
    finalOverMatch.legalBalls = 19 * 6;
    const afterFinalOverStart = resolvePredictionEligibility(finalOverMatch, [
      { seq: 115, isLegal: true, extraType: "none" },
    ]);
    assert.equal(afterFinalOverStart.status, "locked");
    assert.equal(afterFinalOverStart.eligibleOver, null);

    // New innings resets to over 0 open
    const nextInnings = createInitialMatchState();
    nextInnings.innings = 2;
    nextInnings.inningsId = "cycle-1-inn-2";
    nextInnings.legalBalls = 0;
    const innStart = resolvePredictionEligibility(nextInnings, []);
    assert.equal(innStart.status, "open");
    assert.equal(innStart.eligibleOver, 0);
  });

  it("allows predicting upcoming over while current over is in play and rejects stale cycles", async () => {
    const match = createInitialMatchState({ cycleNumber: 2, lastSeq: 123 });
    match.legalBalls = 2; // over 0 in progress
    const state = setupDbState({
      match,
      balls: [
        { matchId: "demo", inningsId: "cycle-2-inn-1", over: 0, ball: 1, seq: 122, runs: 1, extraType: "none", isLegal: true },
        { matchId: "demo", inningsId: "cycle-2-inn-1", over: 0, ball: 2, seq: 123, runs: 4, extraType: "none", isLegal: true },
      ],
      predictions: [
        {
          _id: "active-p1",
          userId: "dev-user-1",
          userName: "Demo Fan 1",
          matchId: "demo",
          inningsId: "cycle-2-inn-1",
          innings: 1,
          over: 0,
          bucket: "6-10",
          points: 0,
          status: "pending",
        },
      ],
    });

    // Window should open upcoming over 1 while showing activeOverPrediction for over 0
    const win = await getPredictionWindow("demo", "dev-user-1");
    assert.equal(win.status, "open");
    assert.equal(win.currentOver, 0);
    assert.equal(win.currentOverLocked, true);
    assert.equal(win.over, 1);
    assert.equal(win.displayOver, 2);
    assert.equal(win.isUpcomingOver, true);
    assert.equal(win.activeOverPrediction.over, 0);

    // Submitting for locked current over 0 -> 409 OVER_LOCKED
    await assert.rejects(
      () =>
        submitPrediction({
          matchId: "demo",
          user: { userId: "dev-user-1", userName: "Demo Fan 1" },
          innings: 1,
          over: 0,
          bucket: "0-5",
        }),
      (err) => err.statusCode === 409 && err.code === "OVER_LOCKED"
    );

    // Submitting for too-far future over 2 -> 409 OVER_NOT_OPEN
    await assert.rejects(
      () =>
        submitPrediction({
          matchId: "demo",
          user: { userId: "dev-user-1", userName: "Demo Fan 1" },
          innings: 1,
          over: 2,
          bucket: "11+",
        }),
      (err) => err.statusCode === 409 && err.code === "OVER_NOT_OPEN"
    );

    // Submitting stale cycleNumber -> 409 STALE_CYCLE
    await assert.rejects(
      () =>
        submitPrediction({
          matchId: "demo",
          user: { userId: "dev-user-1", userName: "Demo Fan 1" },
          innings: 1,
          over: 1,
          bucket: "6-10",
          cycleNumber: 1,
        }),
      (err) => err.statusCode === 409 && err.code === "STALE_CYCLE"
    );

    // Submitting stale inningsId -> 409 STALE_INNINGS
    await assert.rejects(
      () =>
        submitPrediction({
          matchId: "demo",
          user: { userId: "dev-user-1", userName: "Demo Fan 1" },
          innings: 1,
          over: 1,
          bucket: "6-10",
          inningsId: "cycle-1-inn-1",
        }),
      (err) => err.statusCode === 409 && err.code === "STALE_INNINGS"
    );

    // Submitting for upcoming over 1 while over 0 is in play -> succeeds!
    const created = await submitPrediction({
      matchId: "demo",
      user: { userId: "dev-user-1", userName: "Demo Fan 1" },
      innings: 1,
      over: 1,
      bucket: "11+",
      inningsId: "cycle-2-inn-1",
      cycleNumber: 2,
    });
    assert.equal(created.prediction.over, 1);
    assert.equal(created.prediction.bucket, "11+");
    assert.equal(created.prediction.inningsId, "cycle-2-inn-1");
    assert.equal(state.predictions.length, 2);
  });

  it("broadcasts prediction_window, prediction_result, and leaderboard_update over WebSocket without affecting ball seq", async () => {
    const match = createInitialMatchState();
    setupDbState({ match, balls: [] });

    const server = http.createServer(app);
    const wsManager = attachWebSocketServer(server, { path: "/ws" });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();

    try {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
      const received = [];
      ws.on("message", (raw) => received.push(JSON.parse(raw.toString())));

      await new Promise((resolve) => ws.once("open", resolve));
      await new Promise((r) => setTimeout(r, 60));

      eventBus.emit(EVENTS.PREDICTION_WINDOW, {
        matchId: "demo",
        window: { over: 0, status: "open" },
      });
      eventBus.emit(EVENTS.PREDICTION_RESULT, {
        matchId: "demo",
        inningsId: "cycle-1-inn-1",
        innings: 1,
        over: 0,
        actualRuns: 8,
        actualBucket: "6-10",
        results: [],
      });
      eventBus.emit(EVENTS.LEADERBOARD_UPDATE, {
        matchId: "demo",
        leaderboard: [{ rank: 1, userId: "u1", userName: "Arjun", totalPoints: 10 }],
      });

      await new Promise((r) => setTimeout(r, 60));

      assert.ok(received.some((m) => m.type === "prediction_window"));
      assert.ok(received.some((m) => m.type === "prediction_result"));
      assert.ok(received.some((m) => m.type === "leaderboard_update"));

      ws.close(1000);
    } finally {
      await wsManager.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
