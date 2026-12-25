import crypto from "node:crypto";
import mongoose from "mongoose";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import {
  formatTransactionError,
  runWithTransactionRetry,
} from "../utils/mongoTransaction.js";
import {
  DEMO_MATCH_ID,
  applyDelivery,
  createInitialMatchState,
  pickDeliveryOutcome,
} from "./cricketEngine.js";

const DEFAULT_INTERVAL_MS = 3000;
const DEFAULT_MAX_TX_RETRIES = 5;
const DEFAULT_MAX_COMMIT_RETRIES = 3;
const DEFAULT_BASE_BACKOFF_MS = 75;
const DEFAULT_MAX_BACKOFF_MS = 600;

/**
 * Strips immutable/internal Mongoose fields before applying `$set` on Match updates.
 */
function toMatchSetPayload(nextMatchState) {
  const {
    _id: _ignoreId,
    __v: _ignoreV,
    createdAt: _ignoreCreatedAt,
    updatedAt: _ignoreUpdatedAt,
    predictionRevision: _ignoreRev,
    ...matchFields
  } = nextMatchState;
  return matchFields;
}

/**
 * Singleton-safe cricket simulator service.
 * Persists every ball and match state update atomically inside a MongoDB
 * transaction, and emits internal events strictly after commit.
 */
export class CricketSimulator {
  constructor({
    matchId = DEMO_MATCH_ID,
    intervalMs = DEFAULT_INTERVAL_MS,
    rng = Math.random,
    maxTxRetries = DEFAULT_MAX_TX_RETRIES,
    maxCommitRetries = DEFAULT_MAX_COMMIT_RETRIES,
    baseBackoffMs = DEFAULT_BASE_BACKOFF_MS,
    maxBackoffMs = DEFAULT_MAX_BACKOFF_MS,
    sleep = undefined,
    instanceId = `pid-${process.pid}-${crypto.randomBytes(2).toString("hex")}`,
  } = {}) {
    this.matchId = matchId;
    this.intervalMs = intervalMs;
    this.rng = rng;
    this.maxTxRetries = maxTxRetries;
    this.maxCommitRetries = maxCommitRetries;
    this.baseBackoffMs = baseBackoffMs;
    this.maxBackoffMs = maxBackoffMs;
    this.sleep = sleep;
    this.instanceId = instanceId;
    this.timer = null;
    this.isProcessing = false;
    this.lastTickStartMs = null;
    this.timingHistory = [];
  }

  getTimingStats() {
    const entries = this.timingHistory;
    if (entries.length === 0) {
      return {
        sampleCount: 0,
        last: null,
        txDurationMs: null,
        tickIntervalMs: null,
        eventBusEmitMs: null,
        retriedCount: 0,
      };
    }

    const summarize = (vals) => {
      if (!vals.length) return null;
      const sorted = [...vals].sort((a, b) => a - b);
      const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
      const pct = (p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
      return {
        min: Number(sorted[0].toFixed(2)),
        avg: Number(avg.toFixed(2)),
        p95: Number(pct(95).toFixed(2)),
        max: Number(sorted[sorted.length - 1].toFixed(2)),
      };
    };

    const txVals = entries.map((e) => e.txDurationMs);
    const intervalVals = entries.map((e) => e.tickIntervalMs).filter((v) => v !== null);
    const emitVals = entries.map((e) => e.eventBusEmitMs).filter((v) => v !== null);
    const retriedCount = entries.filter((e) => e.txAttempts > 1 || e.commitAttempts > 1).length;

    return {
      sampleCount: entries.length,
      last: entries[entries.length - 1],
      txDurationMs: summarize(txVals),
      tickIntervalMs: summarize(intervalVals),
      eventBusEmitMs: summarize(emitVals),
      retriedCount,
    };
  }

  /**
   * Ensures the persistent demo match document exists in MongoDB.
   * Recovers existing state after backend restarts without resetting progress.
   */
  async ensureMatchExists() {
    const existing = await Match.findOne({ matchId: this.matchId }).lean();
    if (existing) {
      return existing;
    }

    const lastBall = await Ball.findOne({ matchId: this.matchId })
      .sort({ seq: -1 })
      .select("seq cycleNumber")
      .lean();

    const initialState = createInitialMatchState({
      matchId: this.matchId,
      cycleNumber: lastBall ? lastBall.cycleNumber + 1 : 1,
      lastSeq: lastBall ? lastBall.seq : 0,
    });

    try {
      const created = await Match.create(initialState);
      return created.toObject();
    } catch (error) {
      // Handle race where another process created the demo match simultaneously
      if (error.code === 11000) {
        return Match.findOne({ matchId: this.matchId }).lean();
      }
      throw error;
    }
  }

  /**
   * Generates a single delivery and commits Match + Ball atomically using a transaction.
   * Emits internal eventBus events ONLY after the transaction commits.
   */
  async generateAndPersistDelivery() {
    if (this.isProcessing) {
      return null;
    }

    this.isProcessing = true;
    const tickStartMs = Date.now();
    const tickIntervalMs = this.lastTickStartMs !== null ? tickStartMs - this.lastTickStartMs : null;
    this.lastTickStartMs = tickStartMs;
    const txStartHr = process.hrtime.bigint();
    let committedPayload = null;
    let txAttempts = 1;
    let commitAttempts = 1;

    try {
      const txOutcome = await runWithTransactionRetry(
        () => mongoose.startSession(),
        async (session) => {
          let matchDoc = await Match.findOne({ matchId: this.matchId }).session(session);
          if (!matchDoc) {
            const lastBall = await Ball.findOne({ matchId: this.matchId })
              .sort({ seq: -1 })
              .select("seq cycleNumber")
              .session(session)
              .lean();

            const initialState = createInitialMatchState({
              matchId: this.matchId,
              cycleNumber: lastBall ? lastBall.cycleNumber + 1 : 1,
              lastSeq: lastBall ? lastBall.seq : 0,
            });
            const [created] = await Match.create([initialState], { session });
            matchDoc = created;
          }

          const currentMatch =
            typeof matchDoc.toObject === "function" ? matchDoc.toObject() : matchDoc;
          const expectedLastSeq = currentMatch.lastSeq;

          const outcome = pickDeliveryOutcome(this.rng);
          const { nextMatchState, ballEvent, transition } = applyDelivery(
            currentMatch,
            outcome,
            new Date()
          );

          // Acquire Match write lock first (matches predictionService lock order)
          // and guard on expected lastSeq so stale snapshots never overwrite newer state.
          const matchFields = toMatchSetPayload(nextMatchState);
          const updatedMatch = await Match.findOneAndUpdate(
            { matchId: this.matchId, lastSeq: expectedLastSeq },
            { $set: matchFields, $inc: { predictionRevision: 1 } },
            { returnDocument: "after", session }
          ).lean();

          if (!updatedMatch) {
            const conflictError = new Error(
              `Match state changed concurrently for "${this.matchId}" (expected lastSeq=${expectedLastSeq}).`
            );
            conflictError.code = 112;
            conflictError.codeName = "WriteConflict";
            conflictError.errorLabels = ["TransientTransactionError"];
            throw conflictError;
          }

          // Persist Ball inside the same atomic transaction; unique (matchId, seq) protects integrity.
          const [savedBall] = await Ball.create([ballEvent], { session });

          return {
            matchId: this.matchId,
            ball: typeof savedBall.toObject === "function" ? savedBall.toObject() : savedBall,
            match: updatedMatch,
            transition,
          };
        },
        {
          maxTxRetries: this.maxTxRetries,
          maxCommitRetries: this.maxCommitRetries,
          baseDelayMs: this.baseBackoffMs,
          maxDelayMs: this.maxBackoffMs,
          rng: this.rng,
          ...(this.sleep ? { sleep: this.sleep } : {}),
          shouldRetry: (error) => error?.code !== 11000,
          onRetry: ({
            stage,
            attempt,
            maxTxRetries,
            commitAttempt,
            maxCommitRetries,
            delayMs,
            error,
          }) => {
            if (stage === "commit") {
              console.warn(
                `[SIMULATOR:${this.instanceId}] Unknown commit result for match "${this.matchId}" (attempt ${attempt}/${maxTxRetries}, commitAttempt ${commitAttempt}/${maxCommitRetries}); retrying commit in ${delayMs}ms: ${formatTransactionError(error)}`
              );
              return;
            }
            console.warn(
              `[SIMULATOR:${this.instanceId}] Transient delivery tx error for match "${this.matchId}" (attempt ${attempt}/${maxTxRetries}, stage=${stage}); retrying in ${delayMs}ms: ${formatTransactionError(error)}`
            );
          },
        }
      );

      committedPayload = txOutcome.result;
      txAttempts = txOutcome.attempts ?? 1;
      commitAttempts = txOutcome.commitAttempts ?? 1;
    } catch (error) {
      if (error?.code === 11000) {
        console.warn(
          `[SIMULATOR:${this.instanceId}] Duplicate delivery sequence prevented for match "${this.matchId}" (possible concurrent simulator instance): ${formatTransactionError(error)}`
        );
        return null;
      }
      const attempt = error?.txAttempt ?? 1;
      const maxRetries = error?.txMaxRetries ?? this.maxTxRetries;
      const stage = error?.txStage ?? "tx";
      console.error(
        `[SIMULATOR:${this.instanceId}] Delivery transaction failed for match "${this.matchId}" (attempt ${attempt}/${maxRetries}, stage=${stage}): ${formatTransactionError(error)}`
      );
      return null;
    } finally {
      this.isProcessing = false;
    }

    const txDurationMs = Number(process.hrtime.bigint() - txStartHr) / 1e6;

    // Emit internal events strictly after transaction commit (ready for Part 3 WebSockets)
    if (committedPayload) {
      const emitStartHr = process.hrtime.bigint();
      eventBus.emit(EVENTS.BALL_CREATED, committedPayload);
      if (committedPayload.transition === "innings_changed") {
        eventBus.emit(EVENTS.INNINGS_CHANGED, committedPayload);
      } else if (committedPayload.transition === "match_cycled") {
        eventBus.emit(EVENTS.MATCH_CYCLED, committedPayload);
      }
      const eventBusEmitMs = Number(process.hrtime.bigint() - emitStartHr) / 1e6;

      this.timingHistory.push({
        seq: committedPayload.ball?.seq ?? null,
        tickIntervalMs,
        txDurationMs: Number(txDurationMs.toFixed(2)),
        txAttempts,
        commitAttempts,
        eventBusEmitMs: Number(eventBusEmitMs.toFixed(2)),
        committedAt: new Date().toISOString(),
      });
      if (this.timingHistory.length > 60) {
        this.timingHistory.shift();
      }
    }

    return committedPayload;
  }

  /**
   * Starts the automatic delivery loop (idempotent: prevents duplicate instances).
   */
  async start() {
    if (this.timer) {
      console.log("[SIMULATOR] Simulator is already running. Skipping duplicate start.");
      return false;
    }

    if (mongoose.connection.readyState !== 1) {
      console.warn(
        "[SIMULATOR] MongoDB is not connected. Simulator will not start until database is available."
      );
      return false;
    }

    const match = await this.ensureMatchExists();
    console.log(
      `[SIMULATOR:${this.instanceId}] Recovered match "${match.matchId}" (${match.battingTeam} ${match.totalRuns}/${match.wickets} in ${match.overs} ov, seq=${match.lastSeq}, inningsId=${match.inningsId}).`
    );

    this.timer = setInterval(() => {
      void this.generateAndPersistDelivery();
    }, this.intervalMs);

    console.log(
      `[SIMULATOR:${this.instanceId}] Started automatic delivery loop every ${this.intervalMs}ms.`
    );
    return true;
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      console.log("[SIMULATOR] Stopped.");
    }
  }

  isRunning() {
    return this.timer !== null;
  }
}

const simulatorInterval = Number(process.env.SIMULATOR_INTERVAL_MS) || DEFAULT_INTERVAL_MS;
const cricketSimulator = new CricketSimulator({
  matchId: DEMO_MATCH_ID,
  intervalMs: simulatorInterval,
});

export default cricketSimulator;
