import Ball from "../models/Ball.js";
import InningsSummary from "../models/InningsSummary.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import { calculateRunRate, formatOvers } from "./cricketEngine.js";
import { getAiProviderManager } from "./aiProviderManager.js";

/**
 * Safely parses JSON even if the model wraps it in markdown fences or `<think>` tags.
 */
export function extractJsonObject(rawText) {
  if (typeof rawText !== "string") return null;
  const cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Computes 100% factual innings statistics directly from persisted Ball documents.
 */
export function computeInningsStats(balls = []) {
  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  let extrasRuns = 0;
  let wides = 0;
  let noBalls = 0;
  const byBatter = new Map();

  for (const ball of balls) {
    totalRuns += Number(ball.runs) || 0;
    if (ball.isWicket) wickets += 1;
    if (ball.isLegal) legalBalls += 1;
    if (ball.extraType === "wide") {
      wides += 1;
      extrasRuns += Number(ball.runs) || 0;
    } else if (ball.extraType === "no-ball") {
      noBalls += 1;
      extrasRuns += Number(ball.runs) || 0;
    }

    if (ball.batter) {
      if (!byBatter.has(ball.batter)) {
        byBatter.set(ball.batter, { name: ball.batter, runs: 0, balls: 0 });
      }
      const stat = byBatter.get(ball.batter);
      if (ball.isLegal) stat.balls += 1;
      const bRuns = Number(ball.batterRuns) || 0;
      stat.runs += bRuns;
      if (ball.isLegal && !ball.isWicket) {
        if (bRuns === 4) fours += 1;
        if (bRuns === 6) sixes += 1;
      }
    }
  }

  let topScorer = { name: null, runs: 0, balls: 0 };
  for (const stat of byBatter.values()) {
    if (
      stat.runs > topScorer.runs ||
      (stat.runs === topScorer.runs && stat.runs > 0 && stat.balls < topScorer.balls)
    ) {
      topScorer = stat;
    }
  }

  return {
    totalRuns,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(totalRuns, legalBalls),
    fours,
    sixes,
    extrasRuns,
    wides,
    noBalls,
    topScorer,
  };
}

/**
 * Deterministic 3-highlight fallback summary built strictly from verified backend stats.
 */
export function buildFallbackHighlights({ battingTeam, bowlingTeam, stats }) {
  const totalBoundaries = stats.fours + stats.sixes;
  const line1 = `${battingTeam} posted ${stats.totalRuns}/${stats.wickets} in ${stats.overs} overs against ${bowlingTeam} (run rate ${stats.runRate.toFixed(2)}).`;
  const line2 = stats.topScorer?.name
    ? `Top scorer was ${stats.topScorer.name} with ${stats.topScorer.runs} runs off ${stats.topScorer.balls} balls.`
    : `No batter recorded runs during the innings.`;
  const line3 = `Total boundaries: ${totalBoundaries} (${stats.fours} fours, ${stats.sixes} sixes) with ${stats.extrasRuns} extras (${stats.wides} wides, ${stats.noBalls} no-balls).`;
  return [line1, line2, line3];
}

/**
 * Strictly validates that AI returned exactly 3 short, grounded highlights
 * with no invented numbers.
 */
export function validateSummaryHighlights(highlights, stats) {
  if (!Array.isArray(highlights) || highlights.length !== 3) {
    return false;
  }

  const allowedNums = new Set(
    [
      stats.totalRuns,
      stats.wickets,
      stats.legalBalls,
      stats.overs,
      stats.runRate,
      stats.runRate.toFixed(2),
      stats.runRate.toFixed(1),
      stats.fours,
      stats.sixes,
      stats.fours + stats.sixes,
      stats.extrasRuns,
      stats.wides,
      stats.noBalls,
      stats.topScorer?.runs ?? 0,
      stats.topScorer?.balls ?? 0,
    ].map((v) => String(v))
  );

  for (const line of highlights) {
    if (typeof line !== "string") return false;
    const trimmed = line.trim();
    if (trimmed.length < 10 || trimmed.length > 180) return false;
    if (/\b(?:lead\s+by|trail\s+by|won\s+by|lost\s+by|century|fifty|hat[\s-]?trick|stadium|weather)\b/i.test(trimmed)) {
      return false;
    }
    const nums = trimmed.match(/\d+(?:\.\d+)?/g) || [];
    for (const num of nums) {
      if (!allowedNums.has(num)) return false;
    }
  }

  return true;
}

/**
 * Generates and persists an innings summary exactly once per unique `(matchId, inningsId)`.
 * Broadcasts `type: "innings_summary"` strictly after persistence succeeds.
 */
export async function generateAndSaveInningsSummary({
  matchId,
  inningsId,
  cycleNumber,
  innings,
  battingTeam,
  bowlingTeam,
}) {
  // Fast check to prevent duplicate generation
  const existing = await InningsSummary.findOne({ matchId, inningsId })
    .select("-__v")
    .lean();
  if (existing) {
    return null;
  }

  const balls = await Ball.find({ matchId, inningsId })
    .sort({ seq: 1 })
    .select("batter runs batterRuns extraType isWicket isLegal")
    .lean();

  if (balls.length === 0) {
    return null;
  }

  const stats = computeInningsStats(balls);
  let highlights = buildFallbackHighlights({ battingTeam, bowlingTeam, stats });
  let summarySource = "fallback";
  let summaryProvider = null;

  try {
    const client = getAiProviderManager();
    const completion = await client.chatCompletion({
      temperature: 0.2,
      maxTokens: 200,
      jsonMode: true,
      priority: "normal",
      feature: "summary",
      messages: [
        {
          role: "system",
          content:
            'Write EXACTLY 3 concise factual cricket innings highlight sentences using ONLY the provided JSON stats. Do NOT invent any numbers, shots, awards, leads, or events. Return valid JSON: {"highlights":["line 1","line 2","line 3"]}.',
        },
        {
          role: "user",
          content: JSON.stringify({ battingTeam, bowlingTeam, stats }),
        },
      ],
    });

    const parsed = extractJsonObject(completion.content);
    if (validateSummaryHighlights(parsed?.highlights, stats)) {
      highlights = parsed.highlights.map((h) => h.trim());
      summarySource = "ai";
      summaryProvider = completion?.provider || null;
    }
  } catch {
    // Keep deterministic factual fallback highlights cleanly labeled "fallback"
  }

  try {
    const saved = await InningsSummary.create({
      matchId,
      inningsId,
      cycleNumber,
      innings,
      battingTeam,
      bowlingTeam,
      highlights,
      summarySource,
      summaryProvider,
      stats,
      createdAt: new Date(),
    });

    const summary = saved.toObject();
    delete summary.__v;

    eventBus.emit(EVENTS.INNINGS_SUMMARY, {
      type: "innings_summary",
      matchId,
      summary,
    });

    return summary;
  } catch (error) {
    if (error?.code === 11000) {
      return null; // Already created concurrently
    }
    throw error;
  }
}

export async function getInningsSummaries(matchId, limit = 6) {
  return InningsSummary.find({ matchId })
    .sort({ createdAt: -1 })
    .limit(Math.min(20, Math.max(1, limit)))
    .select("-__v")
    .lean();
}

let listenerRegistered = false;

export function initInningsSummaryListeners() {
  if (listenerRegistered) return;
  listenerRegistered = true;

  const handler = (payload) => {
    const ball = payload?.ball;
    if (!payload?.matchId || !ball?.inningsId) return;

    // Generate asynchronously — never block simulator tick
    void generateAndSaveInningsSummary({
      matchId: payload.matchId,
      inningsId: ball.inningsId,
      cycleNumber: ball.cycleNumber,
      innings: ball.innings,
      battingTeam: ball.scoreboard?.battingTeam || "Team A",
      bowlingTeam: ball.scoreboard?.bowlingTeam || "Team B",
    }).catch((err) => {
      console.error(
        `[AI] Innings summary failed for ${payload.matchId}/${ball.inningsId}: ${err.message}`
      );
    });
  };

  eventBus.on(EVENTS.INNINGS_CHANGED, handler);
  eventBus.on(EVENTS.MATCH_CYCLED, handler);
}
