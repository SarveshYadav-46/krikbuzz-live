import mongoose from "mongoose";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import {
  DEMO_MATCH_ID,
  applyDelivery,
  createInitialMatchState,
  pickDeliveryOutcome,
} from "./cricketEngine.js";

const DEFAULT_INTERVAL_MS = 3000;
const MAX_TX_RETRIES = 3;

function isTransientTxError(error) {
  if (!error) return false;
  if (error.code === 112) return true;
  if (
    typeof error.hasErrorLabel === "function" &&
    error.hasErrorLabel("TransientTransactionError")
  ) {
    return true;
  }
  return (
    Array.isArray(error.errorLabels) &&
    error.errorLabels.includes("TransientTransactionError")
  );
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
  } = {}) {
    this.matchId = matchId;
    this.intervalMs = intervalMs;
    this.rng = rng;
    this.timer = null;
    this.isProcessing = false;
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
    let committedPayload = null;

    try {
      for (let attempt = 1; attempt <= MAX_TX_RETRIES; attempt += 1) {
        const session = await mongoose.startSession();
        try {
          session.startTransaction();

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

          const outcome = pickDeliveryOutcome(this.rng);
          const { nextMatchState, ballEvent, transition } = applyDelivery(
            matchDoc.toObject(),
            outcome,
            new Date()
          );

          // Persist Ball document first so unique (matchId, seq) protects integrity
          const [savedBall] = await Ball.create([ballEvent], { session });

          // Keep predictionRevision monotonic as a shared write-conflict guard
          const { predictionRevision: _ignoreRev, ...matchFields } = nextMatchState;
          const updatedMatch = await Match.findOneAndUpdate(
            { matchId: this.matchId },
            { $set: matchFields, $inc: { predictionRevision: 1 } },
            { returnDocument: "after", session }
          ).lean();

          await session.commitTransaction();

          committedPayload = {
            matchId: this.matchId,
            ball: savedBall.toObject(),
            match: updatedMatch,
            transition,
          };
          break;
        } catch (error) {
          if (session.inTransaction()) {
            await session.abortTransaction();
          }
          if (error.code === 11000) {
            console.warn(
              `[SIMULATOR] Duplicate delivery sequence prevented for match "${this.matchId}".`
            );
            return null;
          }
          if (isTransientTxError(error) && attempt < MAX_TX_RETRIES) {
            continue;
          }
          console.error(`[SIMULATOR] Delivery transaction failed: ${error.message}`);
          return null;
        } finally {
          await session.endSession();
        }
      }
    } finally {
      this.isProcessing = false;
    }

    // Emit internal events strictly after transaction commit (ready for Part 3 WebSockets)
    if (committedPayload) {
      eventBus.emit(EVENTS.BALL_CREATED, committedPayload);
      if (committedPayload.transition === "innings_changed") {
        eventBus.emit(EVENTS.INNINGS_CHANGED, committedPayload);
      } else if (committedPayload.transition === "match_cycled") {
        eventBus.emit(EVENTS.MATCH_CYCLED, committedPayload);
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
      `[SIMULATOR] Recovered match "${match.matchId}" (${match.battingTeam} ${match.totalRuns}/${match.wickets} in ${match.overs} ov, seq=${match.lastSeq}, inningsId=${match.inningsId}).`
    );

    this.timer = setInterval(() => {
      void this.generateAndPersistDelivery();
    }, this.intervalMs);

    console.log(
      `[SIMULATOR] Started automatic delivery loop every ${this.intervalMs}ms.`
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
