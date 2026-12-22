import { BALLS_PER_OVER, MAX_OVERS } from "./cricketEngine.js";

export const BUCKETS = ["0-5", "6-10", "11+"];
export const EXACT_BUCKET_POINTS = 10;
export const ADJACENT_BUCKET_POINTS = 3;
export const INCORRECT_BUCKET_POINTS = 0;

/**
 * Documented over numbering convention:
 * Overs are 0-indexed to match Ball.over in MongoDB:
 *   - over: 0 -> 1st over (scoreboard 0.0 to 1.0)
 *   - over: 5 -> 6th over (scoreboard 5.0 to 6.0)
 *   - over: 19 -> 20th over (scoreboard 19.0 to 20.0)
 */
export const OVER_CONVENTION =
  "0-indexed (over 0 is the 1st over, over 5 is the 6th over, up to over 19)";

/**
 * Documented policy for incomplete overs when an innings ends early
 * (e.g., 10 wickets fall or the target is chased mid-over):
 * Pending predictions for that over are scored using the actual total runs
 * recorded in that over (including extras) before the innings ended, so no
 * prediction remains stuck in pending state forever.
 */
export const INCOMPLETE_OVER_SCORING_POLICY =
  "score_with_actual_runs_recorded";

export function isValidBucket(bucket) {
  return typeof bucket === "string" && BUCKETS.includes(bucket);
}

/**
 * Maps total runs in an over (including wides & no-balls) to its bucket.
 */
export function getBucketForRuns(runs) {
  const safeRuns = Math.max(0, Math.floor(runs));
  if (safeRuns <= 5) return "0-5";
  if (safeRuns <= 10) return "6-10";
  return "11+";
}

/**
 * Calculates points for a predicted bucket against actual runs in an over.
 * - Exact bucket: 10 points
 * - Adjacent bucket: 3 points
 * - Non-adjacent bucket: 0 points
 */
export function calculatePredictionPoints(predictedBucket, actualRuns) {
  if (!isValidBucket(predictedBucket)) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket}`);
  }
  const actualBucket = getBucketForRuns(actualRuns);
  const predictedIdx = BUCKETS.indexOf(predictedBucket);
  const actualIdx = BUCKETS.indexOf(actualBucket);
  const distance = Math.abs(predictedIdx - actualIdx);

  let points = INCORRECT_BUCKET_POINTS;
  if (distance === 0) {
    points = EXACT_BUCKET_POINTS;
  } else if (distance === 1) {
    points = ADJACENT_BUCKET_POINTS;
  }

  return {
    actualRuns: Math.max(0, Math.floor(actualRuns)),
    actualBucket,
    points,
  };
}

/**
 * Sums total runs for an over across all persisted deliveries (including extras).
 */
export function calculateOverRuns(balls) {
  if (!Array.isArray(balls) || balls.length === 0) return 0;
  return balls.reduce((sum, ball) => sum + (Number(ball?.runs) || 0), 0);
}

/**
 * Returns the current 0-indexed upcoming/active over number from match legalBalls.
 */
export function getCurrentOverIndex(legalBalls) {
  const rawOver = Math.floor(Math.max(0, legalBalls || 0) / BALLS_PER_OVER);
  return Math.min(rawOver, MAX_OVERS - 1);
}

/**
 * Ranks aggregated user leaderboard rows deterministically.
 * Tie-break order: totalPoints DESC, correctPredictions DESC, totalPredictions ASC, userName ASC.
 * Uses standard competition ranking (1, 1, 3) when totalPoints and correctPredictions tie.
 */
export function rankLeaderboardRows(rows) {
  const sorted = [...rows].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.correctPredictions !== a.correctPredictions) {
      return b.correctPredictions - a.correctPredictions;
    }
    if (a.totalPredictions !== b.totalPredictions) {
      return a.totalPredictions - b.totalPredictions;
    }
    return String(a.userName || "").localeCompare(String(b.userName || ""));
  });

  let currentRank = 0;
  let prevKey = null;

  return sorted.map((row, index) => {
    const key = `${row.totalPoints}:${row.correctPredictions}`;
    if (key !== prevKey) {
      currentRank = index + 1;
      prevKey = key;
    }
    return {
      rank: currentRank,
      userId: row.userId,
      userName: row.userName,
      totalPredictions: row.totalPredictions,
      correctPredictions: row.correctPredictions,
      totalPoints: row.totalPoints,
    };
  });
}
