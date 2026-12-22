import mongoose from "mongoose";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import Prediction from "../models/Prediction.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import { BALLS_PER_OVER, MAX_OVERS } from "./cricketEngine.js";
import {
  BUCKETS,
  INCOMPLETE_OVER_SCORING_POLICY,
  OVER_CONVENTION,
  calculateOverRuns,
  calculatePredictionPoints,
  getCurrentOverIndex,
  isValidBucket,
  rankLeaderboardRows,
} from "./predictionScoring.js";

const MAX_TX_RETRIES = 3;

export class PredictionError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.name = "PredictionError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

function isTransientTransactionError(error) {
  if (!error) return false;
  if (error.code === 112) return true; // WriteConflict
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
 * Resolves the next eligible prediction over from the live match state and
 * deliveries bowled in the current over.
 *
 * Rules:
 * - Before ball 1 of the current over (0 deliveries incl. extras): currentOver is OPEN.
 * - Once ball 1 of the current over is bowled (legal, wide, or no-ball):
 *     - currentOver is LOCKED.
 *     - The UPCOMING over (currentOver + 1) is OPEN until its own first delivery.
 * - Once ball 1 of the final over (over 19) is bowled: no more overs remain in this innings -> LOCKED.
 */
export function resolvePredictionEligibility(match, currentOverBalls = []) {
  const currentOver = getCurrentOverIndex(match.legalBalls);

  if (match.status === "completed") {
    return {
      currentOver,
      currentOverStarted: currentOverBalls.length > 0,
      eligibleOver: null,
      status: "locked",
      lockReason: "Match completed.",
    };
  }

  if (match.legalBalls >= MAX_OVERS * BALLS_PER_OVER) {
    return {
      currentOver,
      currentOverStarted: true,
      eligibleOver: null,
      status: "locked",
      lockReason: "Innings complete.",
    };
  }

  const currentOverStarted = currentOverBalls.length > 0;
  if (!currentOverStarted) {
    return {
      currentOver,
      currentOverStarted: false,
      eligibleOver: currentOver,
      status: "open",
      lockReason: null,
    };
  }

  // Current over has started (legal, wide, or no-ball) -> open the UPCOMING over
  const nextOver = currentOver + 1;
  if (nextOver < MAX_OVERS) {
    return {
      currentOver,
      currentOverStarted: true,
      eligibleOver: nextOver,
      status: "open",
      lockReason: null,
    };
  }

  // Final over (index 19 / Over 20) already started -> no upcoming over in this innings
  const hasExtraOnly = currentOverBalls.every((b) => !b.isLegal);
  return {
    currentOver,
    currentOverStarted: true,
    eligibleOver: null,
    status: "locked",
    lockReason: hasExtraOnly
      ? "Final over locked after opening extra delivery (wide/no-ball). Next window opens in the new innings."
      : "Final over of the innings is in progress. Next window opens in the new innings.",
  };
}

/**
 * Builds the prediction window view for the current match state.
 */
export async function getPredictionWindow(matchId, userId = null, session = null) {
  const matchQuery = Match.findOne({ matchId }).select("-__v");
  if (session) matchQuery.session(session);
  const match = await matchQuery.lean();

  if (!match) {
    throw new PredictionError(404, "MATCH_NOT_FOUND", `Match '${matchId}' not found.`);
  }

  const currentOver = getCurrentOverIndex(match.legalBalls);
  const ballsQuery = Ball.find({
    matchId,
    inningsId: match.inningsId,
    over: currentOver,
  }).select("seq isLegal extraType");
  if (session) ballsQuery.session(session);
  const currentOverBalls = await ballsQuery.lean();

  const eligibility = resolvePredictionEligibility(match, currentOverBalls);
  const targetOver =
    eligibility.eligibleOver !== null ? eligibility.eligibleOver : eligibility.currentOver;

  let userPrediction = null;
  if (userId && targetOver !== null) {
    const predQuery = Prediction.findOne({
      userId,
      matchId,
      inningsId: match.inningsId,
      over: targetOver,
    }).select("-__v");
    if (session) predQuery.session(session);
    userPrediction = await predQuery.lean();
  }

  // Also check if the user already has a pending prediction on the active/current over in play
  let activeOverPrediction = null;
  if (userId && eligibility.currentOverStarted && targetOver !== eligibility.currentOver) {
    const activeQuery = Prediction.findOne({
      userId,
      matchId,
      inningsId: match.inningsId,
      over: eligibility.currentOver,
    }).select("-__v");
    if (session) activeQuery.session(session);
    activeOverPrediction = await activeQuery.lean();
  }

  return {
    matchId: match.matchId,
    innings: match.innings,
    inningsId: match.inningsId,
    cycleNumber: match.cycleNumber,
    battingTeam: match.battingTeam,
    currentOver: eligibility.currentOver,
    displayCurrentOver: eligibility.currentOver + 1,
    currentOverLocked: eligibility.currentOverStarted,
    over: targetOver,
    displayOver: targetOver + 1,
    isUpcomingOver:
      eligibility.eligibleOver !== null &&
      eligibility.eligibleOver > eligibility.currentOver,
    overConvention: OVER_CONVENTION,
    incompleteOverPolicy: INCOMPLETE_OVER_SCORING_POLICY,
    status: eligibility.status,
    lockReason: eligibility.lockReason,
    deliveriesInCurrentOver: currentOverBalls.length,
    legalBalls: match.legalBalls,
    buckets: BUCKETS,
    userPrediction,
    activeOverPrediction,
  };
}

/**
 * Submits a user prediction inside a MongoDB transaction using the shared
 * `Match.predictionRevision` write-conflict guard so concurrent simulator
 * deliveries and prediction writes serialize strictly without race conditions.
 *
 * Contract: { innings, over, bucket }
 * Optional stale-cycle guards (backward compatible): { inningsId, cycleNumber }
 */
export async function submitPrediction({
  matchId,
  user,
  innings,
  over,
  bucket,
  inningsId = undefined,
  cycleNumber = undefined,
}) {
  if (!user?.userId || !user?.userName) {
    throw new PredictionError(401, "AUTH_REQUIRED", "Valid user identity is required.");
  }

  if (innings !== 1 && innings !== 2) {
    throw new PredictionError(
      400,
      "INVALID_INNINGS",
      "Field 'innings' must be 1 or 2."
    );
  }

  if (!Number.isInteger(over) || over < 0 || over >= MAX_OVERS) {
    throw new PredictionError(
      400,
      "INVALID_OVER",
      `Field 'over' must be an integer between 0 and ${MAX_OVERS - 1} (0-indexed).`
    );
  }

  if (!isValidBucket(bucket)) {
    throw new PredictionError(
      400,
      "INVALID_BUCKET",
      `Field 'bucket' must be one of: ${BUCKETS.join(", ")}.`
    );
  }

  if (inningsId !== undefined && typeof inningsId !== "string") {
    throw new PredictionError(
      400,
      "INVALID_INNINGS_ID",
      "Optional field 'inningsId' must be a string."
    );
  }

  if (
    cycleNumber !== undefined &&
    (!Number.isInteger(cycleNumber) || cycleNumber < 1)
  ) {
    throw new PredictionError(
      400,
      "INVALID_CYCLE_NUMBER",
      "Optional field 'cycleNumber' must be a positive integer."
    );
  }

  let lastError = null;

  for (let attempt = 1; attempt <= MAX_TX_RETRIES; attempt += 1) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // Shared write-conflict guard: touching the Match document serializes
      // this transaction against the simulator's ball commit transaction.
      const match = await Match.findOneAndUpdate(
        { matchId },
        { $inc: { predictionRevision: 1 } },
        { returnDocument: "after", session }
      ).lean();

      if (!match) {
        throw new PredictionError(404, "MATCH_NOT_FOUND", `Match '${matchId}' not found.`);
      }

      if (match.status === "completed") {
        throw new PredictionError(409, "MATCH_COMPLETED", "Match is already completed.");
      }

      // Reject stale predictions targeting a previous simulation cycle / innings
      if (cycleNumber !== undefined && cycleNumber !== match.cycleNumber) {
        throw new PredictionError(
          409,
          "STALE_CYCLE",
          `Prediction targets cycle ${cycleNumber}, but the match is now on cycle ${match.cycleNumber}.`
        );
      }

      if (inningsId !== undefined && inningsId !== match.inningsId) {
        throw new PredictionError(
          409,
          "STALE_INNINGS",
          `Prediction targets innings '${inningsId}', but the active innings is '${match.inningsId}'.`
        );
      }

      if (match.innings !== innings) {
        throw new PredictionError(
          409,
          "INNINGS_MISMATCH",
          `Predictions are only accepted for the current innings (${match.innings}).`
        );
      }

      const currentOver = getCurrentOverIndex(match.legalBalls);
      const currentOverBalls = await Ball.find({
        matchId,
        inningsId: match.inningsId,
        over: currentOver,
      })
        .select("seq isLegal extraType")
        .session(session)
        .lean();

      const eligibility = resolvePredictionEligibility(match, currentOverBalls);

      if (eligibility.eligibleOver === null) {
        throw new PredictionError(
          409,
          "OVER_LOCKED",
          eligibility.lockReason || "No upcoming over is currently open for predictions."
        );
      }

      if (over !== eligibility.eligibleOver) {
        if (over < eligibility.eligibleOver) {
          throw new PredictionError(
            409,
            "OVER_LOCKED",
            `Predictions for over ${over} (Over ${over + 1}) are locked. Upcoming open over is ${eligibility.eligibleOver} (Over ${eligibility.eligibleOver + 1}).`
          );
        }
        throw new PredictionError(
          409,
          "OVER_NOT_OPEN",
          `Only the upcoming over (${eligibility.eligibleOver}, i.e., Over ${eligibility.eligibleOver + 1}) is open for predictions.`
        );
      }

      // Defense-in-depth check: verify NO delivery (incl. wides and no-balls) exists for target `over`
      const firstBallInTargetOver = await Ball.findOne({
        matchId,
        inningsId: match.inningsId,
        over,
      })
        .select("seq isLegal extraType")
        .session(session)
        .lean();

      if (firstBallInTargetOver) {
        throw new PredictionError(
          409,
          "OVER_LOCKED",
          `Predictions for over ${over} (Over ${over + 1}) are locked because a delivery has already been bowled.`
        );
      }

      // Check for duplicate prediction before insert (unique index also enforces atomically)
      const duplicate = await Prediction.findOne({
        userId: user.userId,
        matchId,
        inningsId: match.inningsId,
        over,
      })
        .select("_id")
        .session(session)
        .lean();

      if (duplicate) {
        throw new PredictionError(
          409,
          "DUPLICATE_PREDICTION",
          `You have already submitted a prediction for innings ${innings}, over ${over}.`
        );
      }

      const [saved] = await Prediction.create(
        [
          {
            userId: user.userId,
            userName: user.userName,
            matchId,
            inningsId: match.inningsId,
            innings: match.innings,
            over,
            bucket,
            actualRuns: null,
            actualBucket: null,
            points: 0,
            status: "pending",
            isTestRecord: Boolean(user.isTestAccount),
            createdAt: new Date(),
            scoredAt: null,
          },
        ],
        { session }
      );

      await session.commitTransaction();

      const prediction = saved.toObject();
      delete prediction.__v;

      const window = await getPredictionWindow(matchId, user.userId);
      return { prediction, window };
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }
      if (error instanceof PredictionError) {
        throw error;
      }
      if (error?.code === 11000) {
        throw new PredictionError(
          409,
          "DUPLICATE_PREDICTION",
          `You have already submitted a prediction for innings ${innings}, over ${over}.`
        );
      }
      lastError = error;
      if (!isTransientTransactionError(error) || attempt === MAX_TX_RETRIES) {
        throw error;
      }
    } finally {
      await session.endSession();
    }
  }

  throw lastError;
}

/**
 * Computes the live leaderboard for a match sorted by points DESC with consistent ties.
 */
export async function getLeaderboard(matchId) {
  const rows = await Prediction.aggregate([
    {
      $match: {
        matchId,
        isTestRecord: { $ne: true },
        userId: { $not: /^dev-user-/ },
      },
    },
    {
      $group: {
        _id: "$userId",
        userId: { $first: "$userId" },
        userName: { $first: "$userName" },
        totalPredictions: { $sum: 1 },
        correctPredictions: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ["$status", "scored"] }, { $eq: ["$points", 10] }] },
              1,
              0,
            ],
          },
        },
        totalPoints: {
          $sum: {
            $cond: [{ $eq: ["$status", "scored"] }, "$points", 0],
          },
        },
      },
    },
  ]);

  return {
    matchId,
    leaderboard: rankLeaderboardRows(rows),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Returns a user's prediction history for a match (newest first).
 */
export async function getPredictionHistory(matchId, userId) {
  const predictions = await Prediction.find({ matchId, userId })
    .sort({ createdAt: -1, over: -1 })
    .select("-__v")
    .lean();

  return predictions;
}

/**
 * Atomically scores all pending predictions for a completed (or innings-ended) over.
 * Guarantees each prediction is scored AT MOST ONCE even across restarts or duplicate events.
 * Emits `prediction:result` and `leaderboard:update` strictly after transaction commit.
 */
export async function scoreCompletedOver({
  matchId,
  inningsId,
  innings,
  over,
}) {
  let committed = null;
  let lastError = null;

  for (let attempt = 1; attempt <= MAX_TX_RETRIES; attempt += 1) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const pendingPredictions = await Prediction.find({
        matchId,
        inningsId,
        over,
        status: "pending",
      }).session(session);

      if (pendingPredictions.length === 0) {
        await session.commitTransaction();
        return { scoredCount: 0, results: [] };
      }

      const overBalls = await Ball.find({
        matchId,
        inningsId,
        over,
      })
        .select("runs isLegal extraType")
        .session(session)
        .lean();

      const actualRuns = calculateOverRuns(overBalls);
      const scoredAt = new Date();
      const results = [];
      let actualBucket = null;

      for (const pred of pendingPredictions) {
        const score = calculatePredictionPoints(pred.bucket, actualRuns);
        actualBucket = score.actualBucket;

        // Conditional atomic update guarantees exactly-once scoring
        const updated = await Prediction.findOneAndUpdate(
          { _id: pred._id, status: "pending" },
          {
            $set: {
              actualRuns: score.actualRuns,
              actualBucket: score.actualBucket,
              points: score.points,
              status: "scored",
              scoredAt,
            },
          },
          { returnDocument: "after", session }
        ).lean();

        if (updated) {
          delete updated.__v;
          results.push(updated);
        }
      }

      await session.commitTransaction();

      if (results.length > 0) {
        committed = {
          matchId,
          inningsId,
          innings,
          over,
          actualRuns,
          actualBucket,
          results,
          scoredAt: scoredAt.toISOString(),
        };
      } else {
        return { scoredCount: 0, results: [] };
      }
      break;
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }
      lastError = error;
      if (!isTransientTransactionError(error) || attempt === MAX_TX_RETRIES) {
        throw error;
      }
    } finally {
      await session.endSession();
    }
  }

  if (!committed) {
    if (lastError) throw lastError;
    return { scoredCount: 0, results: [] };
  }

  // Broadcast strictly after commit
  eventBus.emit(EVENTS.PREDICTION_RESULT, committed);
  const leaderboardPayload = await getLeaderboard(matchId);
  eventBus.emit(EVENTS.LEADERBOARD_UPDATE, leaderboardPayload);

  return {
    scoredCount: committed.results.length,
    actualRuns: committed.actualRuns,
    actualBucket: committed.actualBucket,
    results: committed.results,
  };
}

/**
 * Reconciles any pending predictions whose over already completed before a restart.
 */
export async function reconcilePendingPredictions(matchId) {
  const match = await Match.findOne({ matchId }).select("inningsId legalBalls").lean();
  if (!match) return 0;

  const pendingGroups = await Prediction.aggregate([
    { $match: { matchId, status: "pending" } },
    {
      $group: {
        _id: { inningsId: "$inningsId", innings: "$innings", over: "$over" },
      },
    },
  ]);

  let totalScored = 0;
  const currentOver = getCurrentOverIndex(match.legalBalls);

  for (const group of pendingGroups) {
    const { inningsId, innings, over } = group._id;
    const isPastInnings = inningsId !== match.inningsId;
    const isPastOver = inningsId === match.inningsId && over < currentOver;

    if (isPastInnings || isPastOver) {
      const outcome = await scoreCompletedOver({
        matchId,
        inningsId,
        innings,
        over,
      });
      totalScored += outcome.scoredCount;
    }
  }

  return totalScored;
}

/**
 * Processes post-commit ball events:
 * - On over completion or innings rollover: scores completed/incomplete over & emits new window.
 * - On the FIRST delivery of an over (incl. wide or no-ball): locks that over and opens the upcoming over.
 */
export async function handlePostDelivery(payload) {
  if (!payload?.matchId || !payload?.ball) return;

  const { matchId, ball, transition } = payload;

  try {
    const completedByBalls =
      ball.isLegal &&
      ball.scoreboard?.legalBalls > 0 &&
      ball.scoreboard.legalBalls % BALLS_PER_OVER === 0;
    const inningsEnded =
      transition === "innings_changed" || transition === "match_cycled";

    if (completedByBalls || inningsEnded) {
      await scoreCompletedOver({
        matchId,
        inningsId: ball.inningsId,
        innings: ball.innings,
        over: ball.over,
      });

      const nextWindow = await getPredictionWindow(matchId);
      eventBus.emit(EVENTS.PREDICTION_WINDOW, { matchId, window: nextWindow });
      return;
    }

    // First delivery of this over (legal, wide, or no-ball) locks it and opens `over + 1`
    const overBallCount = await Ball.countDocuments({
      matchId,
      inningsId: ball.inningsId,
      over: ball.over,
    });

    if (overBallCount === 1) {
      const updatedWindow = await getPredictionWindow(matchId);
      eventBus.emit(EVENTS.PREDICTION_WINDOW, { matchId, window: updatedWindow });
    }
  } catch (error) {
    console.error(
      `[PREDICTION] Post-delivery processing failed for match "${matchId}" (seq=${ball.seq}): ${error.message}`
    );
  }
}

let listenerRegistered = false;

/**
 * Subscribes prediction scoring & window broadcasting once to committed ball events.
 */
export function initPredictionListeners() {
  if (listenerRegistered) return;
  listenerRegistered = true;

  eventBus.on(EVENTS.BALL_CREATED, (payload) => {
    void handlePostDelivery(payload);
  });
}
