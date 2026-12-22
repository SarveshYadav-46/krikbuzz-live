import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import app from "../app.js";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import { CricketSimulator } from "../services/cricketSimulator.js";
import { createInitialMatchState } from "../services/cricketEngine.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import {
  computeBackoffDelayMs,
  formatTransactionError,
  isTransientTransactionError,
  isUnknownTransactionCommitResult,
  runWithTransactionRetry,
} from "../utils/mongoTransaction.js";

function withServer(fn) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, async () => {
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

describe("Simulator Guard & Recovery Tests", () => {
  const originalReadyStateDesc = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    "readyState"
  );
  const originalMatchFindOne = Match.findOne;
  const originalMatchCreate = Match.create;
  const originalBallFindOne = Ball.findOne;

  afterEach(() => {
    Match.findOne = originalMatchFindOne;
    Match.create = originalMatchCreate;
    Ball.findOne = originalBallFindOne;
    if (originalReadyStateDesc) {
      Object.defineProperty(
        mongoose.connection,
        "readyState",
        originalReadyStateDesc
      );
    }
  });

  it("prevents duplicate simulator instances on repeated start() calls", async () => {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });

    const persisted = createInitialMatchState({ lastSeq: 12 });
    Match.findOne = () => ({ lean: async () => persisted });

    const sim = new CricketSimulator({ intervalMs: 60000 });
    const firstStart = await sim.start();
    const secondStart = await sim.start();

    assert.equal(firstStart, true);
    assert.equal(secondStart, false);
    assert.equal(sim.isRunning(), true);
    sim.stop();
    assert.equal(sim.isRunning(), false);
  });

  it("recovers existing persisted match state instead of resetting", async () => {
    const persisted = createInitialMatchState({ cycleNumber: 3, lastSeq: 45 });
    let createCalled = false;

    Match.findOne = () => ({ lean: async () => persisted });
    Match.create = async () => {
      createCalled = true;
      return persisted;
    };

    const sim = new CricketSimulator({ intervalMs: 60000 });
    const recovered = await sim.ensureMatchExists();

    assert.equal(createCalled, false);
    assert.equal(recovered.cycleNumber, 3);
    assert.equal(recovered.lastSeq, 45);
    assert.equal(recovered.inningsId, "cycle-3-inn-1");
  });

  it("prevents overlapping delivery processing when isProcessing is true", async () => {
    const sim = new CricketSimulator({ intervalMs: 60000 });
    sim.isProcessing = true;
    const result = await sim.generateAndPersistDelivery();
    assert.equal(result, null);
  });

  it("defaults simulator interval to 3000ms", () => {
    const sim = new CricketSimulator();
    assert.equal(sim.intervalMs, 3000);
  });
});

describe("Transaction Retry, Conflict & Commit Recovery Regression Tests", () => {
  const origStartSession = mongoose.startSession;
  const origMatchFindOne = Match.findOne;
  const origMatchFindOneAndUpdate = Match.findOneAndUpdate;
  const origMatchCreate = Match.create;
  const origBallFindOne = Ball.findOne;
  const origBallCreate = Ball.create;
  const origConsoleError = console.error;
  const origConsoleWarn = console.warn;

  afterEach(() => {
    mongoose.startSession = origStartSession;
    Match.findOne = origMatchFindOne;
    Match.findOneAndUpdate = origMatchFindOneAndUpdate;
    Match.create = origMatchCreate;
    Ball.findOne = origBallFindOne;
    Ball.create = origBallCreate;
    console.error = origConsoleError;
    console.warn = origConsoleWarn;
    eventBus.removeAllListeners(EVENTS.BALL_CREATED);
    eventBus.removeAllListeners(EVENTS.INNINGS_CHANGED);
    eventBus.removeAllListeners(EVENTS.MATCH_CYCLED);
  });

  function makeFakeSession({
    onCommit = async () => {},
    onAbort = async () => {},
  } = {}) {
    let inTx = false;
    const session = {
      startCalls: 0,
      commitCalls: 0,
      abortCalls: 0,
      endCalls: 0,
      startTransaction: () => {
        session.startCalls += 1;
        inTx = true;
      },
      commitTransaction: async () => {
        session.commitCalls += 1;
        await onCommit(session);
        inTx = false;
      },
      abortTransaction: async () => {
        session.abortCalls += 1;
        await onAbort(session);
        inTx = false;
      },
      endSession: async () => {
        session.endCalls += 1;
        inTx = false;
      },
      inTransaction: () => inTx,
    };
    return session;
  }

  function makeWriteConflictError(
    message = "Caused by :: :: Please retry your operation or multi-document transaction."
  ) {
    const err = new Error(message);
    err.code = 112;
    err.codeName = "WriteConflict";
    err.errorLabels = ["TransientTransactionError"];
    err.hasErrorLabel = (label) => err.errorLabels.includes(label);
    return err;
  }

  function makeUnknownCommitError() {
    const err = new Error("Primary stepped down during commit");
    err.code = 10107;
    err.codeName = "NotWritablePrimary";
    err.errorLabels = ["UnknownTransactionCommitResult"];
    err.hasErrorLabel = (label) => err.errorLabels.includes(label);
    return err;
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

  it("classifies transient errors, unknown commit results, backoff jitter, and formats diagnostics", () => {
    const conflict = makeWriteConflictError();
    assert.equal(isTransientTransactionError(conflict), true);
    assert.equal(isUnknownTransactionCommitResult(conflict), false);

    const formatted = formatTransactionError(conflict);
    assert.match(formatted, /code=112/);
    assert.match(formatted, /codeName=WriteConflict/);
    assert.match(formatted, /labels=\[TransientTransactionError\]/);
    assert.match(formatted, /Please retry your operation/);

    const unknownCommit = makeUnknownCommitError();
    assert.equal(isUnknownTransactionCommitResult(unknownCommit), true);

    const timedOutCommit = makeUnknownCommitError();
    timedOutCommit.code = 50;
    timedOutCommit.codeName = "MaxTimeMSExpired";
    assert.equal(isUnknownTransactionCommitResult(timedOutCommit), false);

    const noSuchTx = new Error("Transaction aborted");
    noSuchTx.code = 251;
    noSuchTx.codeName = "NoSuchTransaction";
    assert.equal(isTransientTransactionError(noSuchTx), true);

    const fromErrorResponse = new Error("transient");
    fromErrorResponse.errorResponse = { errorLabels: ["TransientTransactionError"] };
    assert.equal(isTransientTransactionError(fromErrorResponse), true);

    const dup = new Error("duplicate key");
    dup.code = 11000;
    assert.equal(isTransientTransactionError(dup), false);

    const d1 = computeBackoffDelayMs(1, { baseDelayMs: 100, maxDelayMs: 500, rng: () => 0 });
    const d2 = computeBackoffDelayMs(2, { baseDelayMs: 100, maxDelayMs: 500, rng: () => 1 });
    const d4 = computeBackoffDelayMs(4, { baseDelayMs: 100, maxDelayMs: 500, rng: () => 1 });
    assert.equal(d1, 50);
    assert.equal(d2, 200);
    assert.equal(d4, 500);
  });

  it("retries simulator delivery on WriteConflict with backoff, strips immutable fields, preserves seq, and emits strictly after commit", async () => {
    const state = {
      match: {
        ...createInitialMatchState({ lastSeq: 0 }),
        _id: "mongo-id-1",
        __v: 3,
        createdAt: new Date("2026-01-01T00:00:00Z"),
        updatedAt: new Date("2026-01-01T00:00:00Z"),
        predictionRevision: 7,
      },
      balls: [],
    };
    const warnings = [];
    console.warn = (msg) => warnings.push(String(msg));

    const sleepCalls = [];
    const emitted = [];
    const capturedUpdates = [];
    let commitDone = false;

    eventBus.on(EVENTS.BALL_CREATED, (payload) => {
      assert.equal(commitDone, true, "BALL_CREATED must only emit after commitTransaction succeeds");
      emitted.push(payload);
    });

    const sessions = [];
    mongoose.startSession = async () => {
      const s = makeFakeSession({
        onCommit: async () => {
          commitDone = true;
        },
        onAbort: async () => {
          // Simulate server already aborted transaction on attempt 1 so secondary error must be swallowed
          if (sessions.length === 1) {
            throw new Error("Transaction already aborted by server");
          }
        },
      });
      sessions.push(s);
      return s;
    };

    Match.findOne = () =>
      makeQuery({
        ...state.match,
        toObject: () => ({ ...state.match }),
      });

    let updateCalls = 0;
    Match.findOneAndUpdate = (filter, update) => {
      updateCalls += 1;
      capturedUpdates.push({ filter, update });
      if (updateCalls === 1) {
        throw makeWriteConflictError();
      }
      assert.equal(filter.lastSeq, state.match.lastSeq);
      assert.equal("_id" in update.$set, false);
      assert.equal("__v" in update.$set, false);
      assert.equal("createdAt" in update.$set, false);
      assert.equal("updatedAt" in update.$set, false);
      assert.equal("predictionRevision" in update.$set, false);
      assert.equal(update.$inc.predictionRevision, 1);

      state.match = {
        ...state.match,
        ...update.$set,
        predictionRevision: state.match.predictionRevision + 1,
      };
      return makeQuery({ ...state.match });
    };

    Ball.create = async ([doc]) => {
      if (state.balls.some((b) => b.matchId === doc.matchId && b.seq === doc.seq)) {
        const dup = new Error("E11000 duplicate key");
        dup.code = 11000;
        throw dup;
      }
      const saved = { ...doc, toObject: () => ({ ...doc }) };
      state.balls.push(saved);
      return [saved];
    };

    const sim = new CricketSimulator({
      intervalMs: 3000,
      rng: () => 0.5,
      baseBackoffMs: 50,
      maxBackoffMs: 200,
      sleep: async (ms) => {
        sleepCalls.push(ms);
      },
    });

    const r1 = await sim.generateAndPersistDelivery();
    assert.ok(r1);
    assert.equal(r1.ball.seq, 1);
    assert.equal(updateCalls, 2);
    assert.equal(sessions.length, 2);
    assert.equal(sleepCalls.length, 1);
    assert.ok(sleepCalls[0] >= 25 && sleepCalls[0] <= 50);
    assert.equal(state.balls.length, 1);
    assert.equal(emitted.length, 1);
    assert.ok(warnings.some((w) => w.includes("code=112") && w.includes("WriteConflict") && w.includes("attempt 1/5")));

    // Subsequent deliveries advance strictly sequentially with zero duplicates
    const r2 = await sim.generateAndPersistDelivery();
    const r3 = await sim.generateAndPersistDelivery();
    assert.deepEqual(
      state.balls.map((b) => b.seq),
      [1, 2, 3]
    );
    assert.equal(r2.ball.seq, 2);
    assert.equal(r3.ball.seq, 3);
    assert.equal(state.match.lastSeq, 3);
    assert.equal(emitted.length, 3);
  });

  it("retries on stale lastSeq guard without inserting a duplicate ball", async () => {
    const state = {
      match: createInitialMatchState({ lastSeq: 5 }),
      balls: [],
    };
    let findCalls = 0;

    mongoose.startSession = async () => makeFakeSession();
    Match.findOne = () => {
      findCalls += 1;
      return makeQuery({
        ...state.match,
        toObject: () => ({ ...state.match }),
      });
    };

    let updateCalls = 0;
    Match.findOneAndUpdate = (filter, update) => {
      updateCalls += 1;
      if (updateCalls === 1) {
        // Simulate another process advancing lastSeq before our update matched
        state.match = { ...state.match, lastSeq: 6 };
        return makeQuery(null);
      }
      assert.equal(filter.lastSeq, 6);
      state.match = { ...state.match, ...update.$set };
      return makeQuery({ ...state.match });
    };

    Ball.create = async ([doc]) => {
      const saved = { ...doc, toObject: () => ({ ...doc }) };
      state.balls.push(saved);
      return [saved];
    };

    const sim = new CricketSimulator({
      rng: () => 0.1,
      baseBackoffMs: 10,
      sleep: async () => {},
    });
    const res = await sim.generateAndPersistDelivery();

    assert.ok(res);
    assert.equal(findCalls, 2);
    assert.equal(updateCalls, 2);
    assert.equal(state.balls.length, 1);
    assert.equal(res.ball.seq, 7);
    assert.equal(state.match.lastSeq, 7);
  });

  it("retries commitTransaction on the same session for UnknownTransactionCommitResult and emits once committed", async () => {
    const state = {
      match: createInitialMatchState({ lastSeq: 10 }),
      balls: [],
    };
    const emitted = [];
    const warnings = [];
    console.warn = (msg) => warnings.push(String(msg));

    eventBus.on(EVENTS.BALL_CREATED, (payload) => emitted.push(payload));

    let commitAttempts = 0;
    const sessions = [];
    mongoose.startSession = async () => {
      const s = makeFakeSession({
        onCommit: async () => {
          commitAttempts += 1;
          if (commitAttempts === 1) {
            throw makeUnknownCommitError();
          }
        },
      });
      sessions.push(s);
      return s;
    };

    Match.findOne = () =>
      makeQuery({
        ...state.match,
        toObject: () => ({ ...state.match }),
      });
    Match.findOneAndUpdate = (_filter, update) => {
      state.match = { ...state.match, ...update.$set };
      return makeQuery({ ...state.match });
    };
    Ball.create = async ([doc]) => {
      const saved = { ...doc, toObject: () => ({ ...doc }) };
      state.balls.push(saved);
      return [saved];
    };

    const sim = new CricketSimulator({
      rng: () => 0.2,
      baseBackoffMs: 10,
      sleep: async () => {},
    });
    const res = await sim.generateAndPersistDelivery();

    assert.ok(res);
    assert.equal(sessions.length, 1, "Commit retry must reuse the same session");
    assert.equal(commitAttempts, 2);
    assert.equal(emitted.length, 1);
    assert.equal(state.balls.length, 1);
    assert.equal(res.ball.seq, 11);
    assert.ok(warnings.some((w) => w.includes("Unknown commit result") && w.includes("UnknownTransactionCommitResult")));
  });

  it("restarts transaction if commit retry yields TransientTransactionError", async () => {
    const sessions = [];
    let attemptSeen = 0;

    const { result, attempts } = await runWithTransactionRetry(
      async () => {
        const s = makeFakeSession({
          onCommit: async () => {
            if (sessions.length === 1 && s.commitCalls === 1) {
              throw makeUnknownCommitError();
            }
            if (sessions.length === 1 && s.commitCalls === 2) {
              throw makeWriteConflictError();
            }
          },
        });
        sessions.push(s);
        return s;
      },
      async (_session, attempt) => {
        attemptSeen = attempt;
        return { ok: true };
      },
      {
        maxTxRetries: 3,
        maxCommitRetries: 3,
        baseDelayMs: 5,
        sleep: async () => {},
      }
    );

    assert.deepEqual(result, { ok: true });
    assert.equal(attempts, 2);
    assert.equal(attemptSeen, 2);
    assert.equal(sessions.length, 2);
  });

  it("does not emit events and logs structured diagnostics when commit result remains unknown or retries exhaust", async () => {
    const state = {
      match: createInitialMatchState({ lastSeq: 20 }),
      balls: [],
    };
    const emitted = [];
    const errors = [];
    console.error = (msg) => errors.push(String(msg));
    console.warn = () => {};

    eventBus.on(EVENTS.BALL_CREATED, (payload) => emitted.push(payload));

    // Case 1: Exhaust UnknownTransactionCommitResult
    mongoose.startSession = async () =>
      makeFakeSession({
        onCommit: async () => {
          throw makeUnknownCommitError();
        },
      });
    Match.findOne = () =>
      makeQuery({
        ...state.match,
        toObject: () => ({ ...state.match }),
      });
    Match.findOneAndUpdate = (_filter, update) => makeQuery({ ...state.match, ...update.$set });
    Ball.create = async ([doc]) => [{ ...doc, toObject: () => ({ ...doc }) }];

    const sim = new CricketSimulator({
      maxTxRetries: 2,
      maxCommitRetries: 2,
      baseBackoffMs: 5,
      sleep: async () => {},
    });
    const res1 = await sim.generateAndPersistDelivery();
    assert.equal(res1, null);
    assert.equal(emitted.length, 0);
    assert.ok(errors.some((e) => e.includes("stage=commit") && e.includes("UnknownTransactionCommitResult")));

    // Case 2: Exhaust WriteConflict retries
    errors.length = 0;
    mongoose.startSession = async () => makeFakeSession();
    Match.findOneAndUpdate = () => {
      throw makeWriteConflictError();
    };

    const res2 = await sim.generateAndPersistDelivery();
    assert.equal(res2, null);
    assert.equal(emitted.length, 0);
    assert.ok(
      errors.some(
        (e) =>
          e.includes("attempt 2/2") &&
          e.includes("code=112") &&
          e.includes("codeName=WriteConflict") &&
          e.includes("labels=[TransientTransactionError]")
      )
    );
  });

  it("does not retry or emit on duplicate key (11000) error", async () => {
    const state = { match: createInitialMatchState({ lastSeq: 3 }) };
    const emitted = [];
    const warnings = [];
    console.warn = (msg) => warnings.push(String(msg));

    eventBus.on(EVENTS.BALL_CREATED, (payload) => emitted.push(payload));

    let sessionCount = 0;
    mongoose.startSession = async () => {
      sessionCount += 1;
      return makeFakeSession();
    };
    Match.findOne = () =>
      makeQuery({
        ...state.match,
        toObject: () => ({ ...state.match }),
      });
    Match.findOneAndUpdate = (_filter, update) => makeQuery({ ...state.match, ...update.$set });
    Ball.create = async () => {
      const dup = new Error("E11000 duplicate key error");
      dup.code = 11000;
      throw dup;
    };

    const sim = new CricketSimulator({ sleep: async () => {} });
    const res = await sim.generateAndPersistDelivery();

    assert.equal(res, null);
    assert.equal(sessionCount, 1);
    assert.equal(emitted.length, 0);
    assert.ok(warnings.some((w) => w.includes("Duplicate delivery sequence prevented")));
  });
});

describe("REST API Contract Tests", () => {
  const originalReadyStateDesc = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    "readyState"
  );
  const originalMatchFind = Match.find;
  const originalMatchFindOne = Match.findOne;
  const originalMatchExists = Match.exists;
  const originalBallFind = Ball.find;

  afterEach(() => {
    Match.find = originalMatchFind;
    Match.findOne = originalMatchFindOne;
    Match.exists = originalMatchExists;
    Ball.find = originalBallFind;
    if (originalReadyStateDesc) {
      Object.defineProperty(
        mongoose.connection,
        "readyState",
        originalReadyStateDesc
      );
    }
  });

  it("GET /api/health returns exact {'status':'ok'}", async () => {
    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/health`);
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.deepEqual(body, { status: "ok" });
    });
  });

  it("GET /api/health/details returns full diagnostics with KrikbuzzLiveDB", async () => {
    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/health/details`);
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.status, "ok");
      assert.equal(body.databaseName, "KrikbuzzLiveDB");
      assert.equal(typeof body.uptime, "number");
    });
  });

  it("validates match ID and since parameter properly", async () => {
    await withServer(async (baseUrl) => {
      const invalidIdRes = await fetch(`${baseUrl}/api/matches/bad$id!`);
      assert.equal(invalidIdRes.status, 400);

      const negSinceRes = await fetch(
        `${baseUrl}/api/matches/demo/balls?since=-5`
      );
      assert.equal(negSinceRes.status, 400);

      const strSinceRes = await fetch(
        `${baseUrl}/api/matches/demo/balls?since=abc`
      );
      assert.equal(strSinceRes.status, 400);
    });
  });

  it("returns balls ordered ascending after since and handles missing match", async () => {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });

    const sampleBalls = [
      { matchId: "demo", seq: 2, runs: 1 },
      { matchId: "demo", seq: 3, runs: 4 },
    ];

    Match.exists = async ({ matchId }) => (matchId === "demo" ? { _id: "1" } : null);
    Ball.find = (query) => {
      assert.equal(query.matchId, "demo");
      assert.deepEqual(query.seq, { $gt: 1 });
      return {
        sort: (sortObj) => {
          assert.deepEqual(sortObj, { seq: 1 });
          return {
            select: () => ({
              lean: async () => sampleBalls,
            }),
          };
        },
      };
    };

    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/matches/demo/balls?since=1`);
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.deepEqual(body, { balls: sampleBalls });

      const missingRes = await fetch(
        `${baseUrl}/api/matches/unknown/balls?since=0`
      );
      assert.equal(missingRes.status, 404);
    });
  });

  it("returns matches list and single match payload when DB is connected", async () => {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });

    const sampleMatch = createInitialMatchState({ lastSeq: 3 });
    Match.find = () => ({
      sort: () => ({
        select: () => ({
          lean: async () => [sampleMatch],
        }),
      }),
    });
    Match.findOne = ({ matchId }) => ({
      select: () => ({
        lean: async () => (matchId === "demo" ? sampleMatch : null),
      }),
    });

    await withServer(async (baseUrl) => {
      const listRes = await fetch(`${baseUrl}/api/matches`);
      const listBody = await listRes.json();
      assert.equal(listRes.status, 200);
      assert.equal(listBody.matches.length, 1);
      assert.equal(listBody.matches[0].matchId, "demo");

      const oneRes = await fetch(`${baseUrl}/api/matches/demo`);
      const oneBody = await oneRes.json();
      assert.equal(oneRes.status, 200);
      assert.equal(oneBody.match.teamA, "India");
      assert.equal(oneBody.match.teamB, "Australia");

      const missingRes = await fetch(`${baseUrl}/api/matches/nope`);
      assert.equal(missingRes.status, 404);
    });
  });
});
