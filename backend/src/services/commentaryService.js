import Ball from "../models/Ball.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import { getCommentaryConfig } from "../config/aiConfig.js";
import { AUSTRALIA_PLAYERS, INDIA_PLAYERS } from "./cricketEngine.js";
import { getAiProviderManager } from "./aiProviderManager.js";

const ALL_KNOWN_PLAYERS = [...INDIA_PLAYERS, ...AUSTRALIA_PLAYERS];
const MAX_COMMENTARY_LENGTH = 180;
const MAX_QUEUE_SIZE = 50;
const MAX_WORKERS = 2;

// Exported defaults reflect the corrected batching window for a 3-second simulator interval
// (5 intervals × 3000ms = 15000ms + 1500ms jitter buffer batches 6 deliveries in 1 request).
export const DEFAULT_BATCH_SIZE = 6;
export const DEFAULT_BATCH_WINDOW_MS = 16_500;

/**
 * Terms that imply specific visual/match details not present in our simulated Ball schema.
 * If the LLM invents any of these, validation rejects the line and falls back safely.
 */
const FORBIDDEN_HALLUCINATION_PATTERNS = [
  /\b(?:cover\s+drive|straight\s+drive|pull\s+shot|hook\s+shot|sweep|reverse\s+sweep|cut\s+shot|upper\s+cut|scoop|helicopter|lofted)\b/i,
  /\b(?:yorker|bouncer|googly|doosra|slider|off[\s-]?cutter|leg[\s-]?cutter|inswinger|outswinger|seam|spin|full\s+toss|short\s+pitch|half[\s-]?volley)\b/i,
  /\b(?:lbw|caught\s+behind|stumped|run\s+out|bowled|edge|slip|mid[\s-]?off|mid[\s-]?on|long[\s-]?on|long[\s-]?off|deep\s+square|fine\s+leg|third\s+man|point|covers|gully)\b/i,
  /\b(?:km\/h|kph|mph|speed|pace\s+of|bowled\s+by|stadium|drs|umpire|hat[\s-]?trick|century|fifty|half[\s-]?century|duck|golden\s+duck)\b/i,
  /\b(?:lead|leads|leading|trail|trails|trailing)\s+(?:[a-z]+\s+){0,2}by\b|\b(?:ahead\s+by|behind\s+by|won\s+by|win\s+by|lost\s+by|victorious|defeated)\b/i,
];

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getOutcomeCacheKey(ball) {
  if (!ball) return null;
  if (ball.isWicket) return "wicket";
  if (ball.extraType === "wide") return "wide";
  if (ball.extraType === "no-ball") return "no-ball";
  return `runs_${Number(ball.runs) || 0}`;
}

function getOutcomeLiteralNumbers(ball) {
  if (ball.isWicket) return new Set();
  if (ball.extraType === "wide" || ball.extraType === "no-ball") return new Set(["1"]);
  return new Set([String(Number(ball.runs) || 0)]);
}

/**
 * Converts a validated AI commentary line into a safe, ball-agnostic factual template.
 * Returns null if any ball-specific number or extra player name remains hardcoded.
 */
export function extractGroundedTemplate(text, ball) {
  if (typeof text !== "string" || !ball?.scoreboard) return null;
  const sb = ball.scoreboard;
  const overBall = `${ball.over}.${ball.ball}`;
  const score = `${sb.totalRuns}/${sb.wickets}`;
  const overs = sb.overs ? String(sb.overs) : null;
  const battingTeam = sb.battingTeam ? String(sb.battingTeam) : null;
  const batter = ball.batter ? String(ball.batter) : null;
  const nonStriker = sb.nonStriker ? String(sb.nonStriker) : null;

  // Reject templates that mention the non-striker or bowling team since those vary per delivery
  if (nonStriker && nonStriker.toLowerCase() !== batter?.toLowerCase()) {
    if (text.toLowerCase().includes(nonStriker.toLowerCase())) return null;
  }
  if (sb.bowlingTeam && text.toLowerCase().includes(String(sb.bowlingTeam).toLowerCase())) {
    return null;
  }

  // First-ball phrasing cannot be generalized to other deliveries
  if (/\bfirst\s+ball\b/i.test(text)) return null;
  if (ball.isWicket && /\b(?:without\s+scoring|without\s+a\s+run|scoreless|failed\s+to\s+score|fails\s+to\s+score|for\s+(?:zero|0|nil|naught|nothing))\b/i.test(text)) {
    return null;
  }

  let template = text;
  // Replace compound tokens; prefer {{OVER_BALL}} when over.ball matches overs
  template = template.replace(new RegExp(escapeRegExp(overBall), "g"), "{{OVER_BALL}}");
  if (overs && overs !== overBall) {
    template = template.replace(new RegExp(escapeRegExp(overs), "g"), "{{OVERS}}");
  }
  template = template.replace(new RegExp(escapeRegExp(score), "g"), "{{SCORE}}");
  if (battingTeam) {
    template = template.replace(new RegExp(escapeRegExp(battingTeam), "gi"), "{{TEAM}}");
  }
  if (batter) {
    template = template.replace(new RegExp(escapeRegExp(batter), "gi"), "{{BATTER}}");
  }

  // Ensure no variable numeric literal (such as run rate, totalRuns, or over number) remains
  const strippedPlaceholders = template.replace(/\{\{[A-Z_]+\}\}/g, "");
  const remainingNumbers = strippedPlaceholders.match(/\d+(?:\.\d+)?/g) || [];
  const allowedStaticNumbers = getOutcomeLiteralNumbers(ball);
  for (const num of remainingNumbers) {
    if (!allowedStaticNumbers.has(num)) {
      return null;
    }
  }

  // Require at least one dynamic placeholder or outcome match so template is meaningful
  if (!template.includes("{{")) {
    return null;
  }

  return template;
}

/**
 * Bounded cache of verified, fact-parameterized AI commentary templates for
 * grounded commentary reuse when live AI quota is conserved or exhausted.
 * Reused lines are ALWAYS labeled `commentarySource: "reused"` (never `"ai"`).
 */
export class GroundedCommentaryCache {
  constructor({ maxTotal = 120, maxPerOutcome = 8 } = {}) {
    this.maxTotal = Math.max(0, maxTotal);
    this.maxPerOutcome = Math.max(1, maxPerOutcome);
    this.byOutcome = new Map();
    this.cursor = new Map();
    this.totalEntries = 0;
  }

  remember(ball, validatedText) {
    if (this.maxTotal === 0) return false;
    const key = getOutcomeCacheKey(ball);
    if (!key) return false;

    const template = extractGroundedTemplate(validatedText, ball);
    if (!template) return false;

    let list = this.byOutcome.get(key);
    if (!list) {
      list = [];
      this.byOutcome.set(key, list);
    }

    if (list.includes(template)) return false;

    if (list.length >= this.maxPerOutcome) {
      list.shift();
      this.totalEntries = Math.max(0, this.totalEntries - 1);
    } else if (this.totalEntries >= this.maxTotal) {
      // Evict oldest template from the largest bucket
      for (const [bucketKey, bucketList] of this.byOutcome.entries()) {
        if (bucketList.length > 0 && bucketKey !== key) {
          bucketList.shift();
          this.totalEntries = Math.max(0, this.totalEntries - 1);
          break;
        }
      }
    }

    list.push(template);
    this.totalEntries += 1;
    return true;
  }

  get(ball) {
    if (this.maxTotal === 0 || !ball?.scoreboard) return null;
    const key = getOutcomeCacheKey(ball);
    const list = this.byOutcome.get(key);
    if (!list || list.length === 0) return null;

    const startIdx = (this.cursor.get(key) || 0) % list.length;
    const sb = ball.scoreboard;
    const replacements = {
      "{{OVER_BALL}}": `${ball.over}.${ball.ball}`,
      "{{OVERS}}": String(sb.overs ?? `${ball.over}.${ball.ball}`),
      "{{SCORE}}": `${sb.totalRuns ?? 0}/${sb.wickets ?? 0}`,
      "{{TEAM}}": String(sb.battingTeam || "Batting team"),
      "{{BATTER}}": String(ball.batter || sb.striker || "The batter"),
    };

    for (let offset = 0; offset < list.length; offset += 1) {
      const idx = (startIdx + offset) % list.length;
      let candidate = list[idx];
      for (const [token, value] of Object.entries(replacements)) {
        candidate = candidate.split(token).join(value);
      }

      const check = validateCommentary(candidate, ball);
      if (check.valid) {
        this.cursor.set(key, (idx + 1) % list.length);
        return {
          commentary: check.text,
          commentarySource: "reused",
          commentaryStatus: "completed",
        };
      }
    }

    return null;
  }

  size() {
    return this.totalEntries;
  }

  clear() {
    this.byOutcome.clear();
    this.cursor.clear();
    this.totalEntries = 0;
  }
}

export const defaultCommentaryCache = new GroundedCommentaryCache();

/**
 * Produces a 100% factual deterministic commentary line from verified ball facts only.
 * Always labeled `commentarySource: "fallback"` (never `"ai"`).
 */
export function buildFallbackCommentary(ball) {
  const sb = ball?.scoreboard || {};
  const overLabel = `${ball.over}.${ball.ball}`;
  const score = `${sb.battingTeam || "Batting team"} ${sb.totalRuns ?? 0}/${sb.wickets ?? 0}`;

  if (ball.isWicket) {
    return `${overLabel}: Wicket! ${ball.batter} is dismissed. ${score}.`;
  }
  if (ball.extraType === "wide") {
    return `${overLabel}: Wide delivery adds 1 extra run. ${score}.`;
  }
  if (ball.extraType === "no-ball") {
    return `${overLabel}: No-ball adds 1 extra run. ${score}.`;
  }
  if (ball.runs === 6) {
    return `${overLabel}: Six! ${ball.batter} adds 6 runs. ${score}.`;
  }
  if (ball.runs === 4) {
    return `${overLabel}: Four! ${ball.batter} adds 4 runs. ${score}.`;
  }
  if (ball.runs === 0) {
    return `${overLabel}: Dot ball to ${ball.batter}. ${score}.`;
  }
  return `${overLabel}: ${ball.batter} scores ${ball.runs} run${ball.runs > 1 ? "s" : ""}. ${score}.`;
}

/**
 * Returns grounded reused commentary when a validated template matches,
 * otherwise deterministic fallback commentary. Never returns `"ai"`.
 */
export function buildReusedOrFallbackCommentary(ball, cache = defaultCommentaryCache) {
  if (cache) {
    const reused = cache.get(ball);
    if (reused) return reused;
  }
  return {
    commentary: buildFallbackCommentary(ball),
    commentarySource: "fallback",
    commentaryStatus: "completed",
  };
}

/**
 * Validates AI-generated commentary against verified ball & scoreboard facts.
 */
export function validateCommentary(rawText, ball, allPlayers = ALL_KNOWN_PLAYERS) {
  if (typeof rawText !== "string") {
    return { valid: false, reason: "Commentary is not a string." };
  }

  const cleaned = rawText
    .replace(/\r?\n/g, " ")
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || cleaned.length < 8) {
    return { valid: false, reason: "Commentary is too short." };
  }
  if (cleaned.length > MAX_COMMENTARY_LENGTH) {
    return { valid: false, reason: "Commentary exceeds max length." };
  }

  for (const pattern of FORBIDDEN_HALLUCINATION_PATTERNS) {
    if (pattern.test(cleaned)) {
      return { valid: false, reason: `Commentary contains unverified detail (${pattern}).` };
    }
  }

  if (/\bfirst\s+ball\b/i.test(cleaned) && !(ball.over === 0 && ball.ball === 1)) {
    return { valid: false, reason: "Commentary incorrectly references the first ball." };
  }

  // Reject ambiguous dismissal phrases that imply the batter scored zero in the innings
  if (
    ball.isWicket &&
    /\b(?:without\s+(?:scoring|a\s+run|adding\s+a\s+run)|scoreless|failed\s+to\s+score|fails\s+to\s+score|for\s+(?:zero|0|nil|naught|nothing))\b/i.test(
      cleaned
    )
  ) {
    return {
      valid: false,
      reason:
        "Commentary ambiguously implies the batter was dismissed without scoring in the innings.",
    };
  }

  // Ensure no uninvolved player name is hallucinated
  const allowedPlayers = new Set(
    [ball.batter, ball.scoreboard?.striker, ball.scoreboard?.nonStriker]
      .filter(Boolean)
      .map((name) => String(name).toLowerCase())
  );

  const lower = cleaned.toLowerCase();
  for (const playerName of allPlayers) {
    const pLower = playerName.toLowerCase();
    if (allowedPlayers.has(pLower)) continue;
    if (lower.includes(pLower)) {
      return {
        valid: false,
        reason: `Commentary mentions unverified player '${playerName}'.`,
      };
    }
  }

  // Ensure every numeric token in commentary is grounded in verified ball facts
  const sb = ball.scoreboard || {};
  const allowedNumbers = new Set(
    [
      ball.runs,
      ball.batterRuns,
      ball.over,
      ball.over + 1,
      ball.ball,
      ball.innings,
      sb.totalRuns,
      sb.wickets,
      sb.legalBalls,
      sb.overs,
      sb.runRate,
      Number(sb.runRate).toFixed(2),
      Number(sb.runRate).toFixed(1),
      `${ball.over}.${ball.ball}`,
      1, // e.g., "1 extra run" / "1 run"
    ]
      .filter((v) => v !== undefined && v !== null)
      .map((v) => String(v))
  );

  const numbersInText = cleaned.match(/\d+(?:\.\d+)?/g) || [];
  for (const num of numbersInText) {
    if (!allowedNumbers.has(num)) {
      return {
        valid: false,
        reason: `Commentary contains unverified number '${num}'.`,
      };
    }
  }

  return { valid: true, text: cleaned };
}

/**
 * Safely strips optional markdown fences or `<think>` blocks before parsing JSON.
 */
function parseJsonSafely(rawText) {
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

function buildBallFacts(ball) {
  return {
    seq: ball.seq,
    over: `${ball.over}.${ball.ball}`,
    batter: ball.batter,
    runs: ball.runs,
    extraType: ball.extraType,
    isWicket: ball.isWicket,
    isLegal: ball.isLegal,
    battingTeam: ball.scoreboard?.battingTeam,
    bowlingTeam: ball.scoreboard?.bowlingTeam,
    totalRuns: ball.scoreboard?.totalRuns,
    wickets: ball.scoreboard?.wickets,
    overs: ball.scoreboard?.overs,
    runRate: ball.scoreboard?.runRate,
  };
}

function isKeyMoment(ball) {
  return Boolean(ball?.isWicket || ball?.runs >= 4);
}

/**
 * Generates grounded commentary for multiple deliveries in ONE LLM request to
 * conserve API quota, while validating each delivery independently and falling
 * back strictly per-ball (never labeling fallback/reused lines as AI-generated).
 */
export async function generateBatchedGroundedCommentary(
  balls = [],
  { cache = defaultCommentaryCache, reuseOnError = false } = {}
) {
  if (!Array.isArray(balls) || balls.length === 0) return new Map();
  if (balls.length === 1) {
    const single = await generateGroundedCommentary(balls[0], { cache, reuseOnError });
    return new Map([[balls[0].seq, single]]);
  }

  const results = new Map();
  try {
    const client = getAiProviderManager();
    const factsList = balls.map(buildBallFacts);
    const completion = await client.chatCompletion({
      temperature: 0.2,
      maxTokens: Math.min(480, 75 * balls.length),
      jsonMode: true,
      priority: "low",
      feature: "commentary",
      messages: [
        {
          role: "system",
          content:
            'You are a concise cricket scoreboard commentator. For EACH delivery in the input array, write EXACTLY ONE grounded sentence (max 20 words) using ONLY that delivery\'s JSON facts. On wicket deliveries, NEVER say "without scoring", "without a run", "for zero", "scoreless", or imply the batter scored zero overall (innings batter totals are not provided). NEVER say "lead by", "trail by", "won by", "duck", shot directions, bowling speeds, dismissal types, fielding positions, or any unverified player or number. Return valid JSON ONLY: {"items":[{"seq":<number>,"commentary":"<sentence>"}]}',
        },
        {
          role: "user",
          content: JSON.stringify({ deliveries: factsList }),
        },
      ],
    });

    const parsed = parseJsonSafely(completion.content);
    const items = Array.isArray(parsed?.items) ? parsed.items : [];
    const bySeq = new Map();
    for (const item of items) {
      if (Number.isInteger(item?.seq) && typeof item?.commentary === "string") {
        bySeq.set(item.seq, item.commentary);
      }
    }

    for (const ball of balls) {
      const candidate = bySeq.get(ball.seq);
      const check = validateCommentary(candidate, ball);
      if (check.valid) {
        if (cache) {
          cache.remember(ball, check.text);
        }
        results.set(ball.seq, {
          commentary: check.text,
          commentarySource: "ai",
          commentaryProvider: completion?.provider || null,
          commentaryStatus: "completed",
        });
      } else {
        results.set(ball.seq, {
          commentary: buildFallbackCommentary(ball),
          commentarySource: "fallback",
          commentaryStatus: "completed",
          validationReason: check.reason,
        });
      }
    }
    return results;
  } catch {
    for (const ball of balls) {
      results.set(
        ball.seq,
        reuseOnError
          ? buildReusedOrFallbackCommentary(ball, cache)
          : {
              commentary: buildFallbackCommentary(ball),
              commentarySource: "fallback",
              commentaryStatus: "completed",
            }
      );
    }
    return results;
  }
}

/**
 * Generates one concise, grounded commentary line via the configured LLM client,
 * falling back to deterministic commentary on error, timeout, missing key, or
 * failed grounding check. Never labels fallback/reused commentary as AI-generated.
 */
export async function generateGroundedCommentary(
  ball,
  { cache = defaultCommentaryCache, reuseOnError = false } = {}
) {
  const facts = buildBallFacts(ball);

  try {
    const client = getAiProviderManager();
    const completion = await client.chatCompletion({
      temperature: 0.2,
      maxTokens: 60,
      priority: "low",
      feature: "commentary",
      messages: [
        {
          role: "system",
          content:
            "You are a concise cricket scoreboard commentator. Write EXACTLY ONE sentence (max 20 words) describing ONLY the provided JSON facts. On wicket deliveries, NEVER say 'without scoring', 'without a run', 'for zero', 'scoreless', or imply the batter scored zero overall (innings batter totals are not provided). NEVER say 'lead by', 'trail by', 'won by', 'duck', shot directions, bowling speeds, dismissal types, fielding positions, or any player name or number not in the JSON.",
        },
        {
          role: "user",
          content: `Facts:\n${JSON.stringify(facts)}`,
        },
      ],
    });

    const check = validateCommentary(completion.content, ball);
    if (check.valid) {
      if (cache) {
        cache.remember(ball, check.text);
      }
      return {
        commentary: check.text,
        commentarySource: "ai",
        commentaryProvider: completion?.provider || null,
        commentaryStatus: "completed",
      };
    }

    return {
      commentary: buildFallbackCommentary(ball),
      commentarySource: "fallback",
      commentaryStatus: "completed",
      validationReason: check.reason,
    };
  } catch {
    return reuseOnError
      ? buildReusedOrFallbackCommentary(ball, cache)
      : {
          commentary: buildFallbackCommentary(ball),
          commentarySource: "fallback",
          commentaryStatus: "completed",
        };
  }
}

/**
 * Bounded async commentary queue preventing LLM latency from blocking simulator ticks
 * or WebSocket score broadcasts. Supports:
 * - Multi-ball batching windows aligned with the 3s simulator interval (default 16.5s / 6 balls)
 * - Budget-aware request pacing (minIntervalMs) so daily quota lasts across 24h
 * - Grounded template reuse (`reused`) and deterministic fallback (`fallback`) when quota is conserved
 * - Out-of-order safety by updating strictly against `{ matchId, seq, commentaryStatus: "pending" }`
 */
export class CommentaryQueue {
  constructor({
    maxQueueSize = MAX_QUEUE_SIZE,
    maxWorkers = MAX_WORKERS,
    batchSize = 1,
    batchWindowMs = 0,
    minIntervalMs = 0,
    mode = "batched",
    cache = null,
    quotaChecker = null,
    now = () => Date.now(),
    generator = generateGroundedCommentary,
    batchGenerator = generateBatchedGroundedCommentary,
  } = {}) {
    this.maxQueueSize = maxQueueSize;
    this.maxWorkers = maxWorkers;
    this.batchSize = Math.max(1, batchSize);
    this.batchWindowMs = Math.max(0, batchWindowMs);
    this.minIntervalMs = Math.max(0, minIntervalMs);
    this.mode = mode;
    this.cache = cache;
    this.quotaChecker = quotaChecker;
    this.now = now;
    this.generator = generator;
    this.batchGenerator = batchGenerator;
    this.pending = [];
    this.activeWorkers = 0;
    this.queuedKeys = new Set();
    this.batchTimer = null;
    this.nextAiAllowedAtMs = 0;
    this.metrics = {
      aiBatches: 0,
      aiLines: 0,
      reusedLines: 0,
      fallbackLines: 0,
      skippedForQuota: 0,
      skippedForThrottle: 0,
      skippedForMode: 0,
    };
  }

  _checkAiEligibility(ball) {
    if (this.mode === "disabled") {
      return { eligible: false, reason: "mode" };
    }
    if (this.mode === "key_moments" && !isKeyMoment(ball)) {
      return { eligible: false, reason: "mode" };
    }

    // If we already have a batch open, allow filling that same batch window before checking minInterval
    const isBatchOpen = this.pending.length > 0;
    if (!isBatchOpen && this.minIntervalMs > 0 && this.now() < this.nextAiAllowedAtMs) {
      return { eligible: false, reason: "throttle" };
    }

    if (typeof this.quotaChecker === "function") {
      const check = this.quotaChecker(ball);
      if (!check?.allowed) {
        return { eligible: false, reason: "quota" };
      }
    }

    return { eligible: true, reason: null };
  }

  _enqueueImmediateFallback(ball, skipReason) {
    if (skipReason === "quota") this.metrics.skippedForQuota += 1;
    else if (skipReason === "throttle") this.metrics.skippedForThrottle += 1;
    else if (skipReason === "mode") this.metrics.skippedForMode += 1;

    const key = `${ball.matchId}:${ball.seq}`;
    this.queuedKeys.add(key);
    const result = buildReusedOrFallbackCommentary(ball, this.cache);
    void this._persistAndEmit(ball, result)
      .catch((error) => {
        console.error(`[AI] Immediate fallback commentary failed (${ball.seq}): ${error.message}`);
      })
      .finally(() => {
        this.queuedKeys.delete(key);
      });
  }

  enqueue(ball) {
    if (!ball?.matchId || !Number.isInteger(ball?.seq)) return false;

    const key = `${ball.matchId}:${ball.seq}`;
    if (this.queuedKeys.has(key)) return false;

    const eligibility = this._checkAiEligibility(ball);
    if (!eligibility.eligible) {
      this._enqueueImmediateFallback(ball, eligibility.reason);
      return true;
    }

    if (this.pending.length >= this.maxQueueSize) {
      // Drop oldest pending item only if severely backed up (restart recovery fills gaps)
      const dropped = this.pending.shift();
      if (dropped) {
        this.queuedKeys.delete(`${dropped.matchId}:${dropped.seq}`);
      }
    }

    this.queuedKeys.add(key);
    this.pending.push(ball);

    if (this.batchSize > 1 && this.batchWindowMs > 0 && this.pending.length < this.batchSize) {
      if (!this.batchTimer) {
        this.batchTimer = setTimeout(() => {
          this.batchTimer = null;
          this._drain();
        }, this.batchWindowMs);
        if (typeof this.batchTimer.unref === "function") {
          this.batchTimer.unref();
        }
      }
      return true;
    }

    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
    this._drain();
    return true;
  }

  _drain() {
    while (this.activeWorkers < this.maxWorkers && this.pending.length > 0) {
      const takeCount = Math.min(this.batchSize, this.pending.length);
      const batch = this.pending.splice(0, takeCount);

      if (this.minIntervalMs > 0) {
        this.nextAiAllowedAtMs = this.now() + this.minIntervalMs;
      }

      this.activeWorkers += 1;
      void this._processBatch(batch)
        .catch((error) => {
          console.error(
            `[AI] Commentary batch failed (${batch.map((b) => b.seq).join(",")}): ${error.message}`
          );
        })
        .finally(() => {
          this.activeWorkers = Math.max(0, this.activeWorkers - 1);
          for (const ball of batch) {
            this.queuedKeys.delete(`${ball.matchId}:${ball.seq}`);
          }
          this._drain();
        });
    }
  }

  async _processBatch(batch) {
    if (batch.length === 1) {
      await this._processOne(batch[0]);
      return;
    }

    this.metrics.aiBatches += 1;
    const resultMap = await this.batchGenerator(batch, {
      cache: this.cache,
      reuseOnError: Boolean(this.cache),
    });
    await Promise.all(
      batch.map((ball) => {
        const result =
          resultMap.get(ball.seq) || buildReusedOrFallbackCommentary(ball, this.cache);
        return this._persistAndEmit(ball, result);
      })
    );
  }

  async _processOne(ball) {
    this.metrics.aiBatches += 1;
    const result = await this.generator(ball, {
      cache: this.cache,
      reuseOnError: Boolean(this.cache),
    });
    return this._persistAndEmit(ball, result);
  }

  async _persistAndEmit(ball, result) {
    const updatedAt = new Date();

    if (result.commentarySource === "ai") this.metrics.aiLines += 1;
    else if (result.commentarySource === "reused") this.metrics.reusedLines += 1;
    else this.metrics.fallbackLines += 1;

    // Conditional update guarantees out-of-order/duplicate completions never overwrite
    const updated = await Ball.findOneAndUpdate(
      {
        matchId: ball.matchId,
        seq: ball.seq,
        commentaryStatus: "pending",
      },
      {
        $set: {
          commentary: result.commentary,
          commentarySource: result.commentarySource,
          commentaryProvider: result.commentaryProvider || null,
          commentaryStatus: result.commentaryStatus,
          commentaryUpdatedAt: updatedAt,
        },
      },
      { returnDocument: "after" }
    ).lean();

    if (!updated) {
      return null;
    }

    const eventPayload = {
      type: "commentary_update",
      matchId: updated.matchId,
      seq: updated.seq,
      commentary: updated.commentary,
      commentarySource: updated.commentarySource,
      commentaryProvider: updated.commentaryProvider || null,
      commentaryStatus: updated.commentaryStatus,
      updatedAt: updatedAt.toISOString(),
    };

    eventBus.emit(EVENTS.COMMENTARY_UPDATE, eventPayload);
    return eventPayload;
  }

  getStats() {
    const nowMs = this.now();
    return {
      mode: this.mode,
      queued: this.pending.length,
      activeWorkers: this.activeWorkers,
      batchSize: this.batchSize,
      batchWindowMs: this.batchWindowMs,
      minIntervalMs: this.minIntervalMs,
      throttleRemainingMs: Math.max(0, this.nextAiAllowedAtMs - nowMs),
      cachedTemplates: this.cache ? this.cache.size() : 0,
      metrics: { ...this.metrics },
    };
  }

  reset() {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
    this.pending.length = 0;
    this.queuedKeys.clear();
    this.nextAiAllowedAtMs = 0;
    this.metrics = {
      aiBatches: 0,
      aiLines: 0,
      reusedLines: 0,
      fallbackLines: 0,
      skippedForQuota: 0,
      skippedForThrottle: 0,
      skippedForMode: 0,
    };
  }
}

function createConfiguredCommentaryQueue() {
  const cfg = getCommentaryConfig();
  return new CommentaryQueue({
    maxQueueSize: cfg.maxQueueSize,
    maxWorkers: cfg.maxWorkers,
    batchSize: cfg.batchSize,
    batchWindowMs: cfg.batchWindowMs,
    minIntervalMs: cfg.minIntervalMs,
    mode: cfg.mode,
    cache: defaultCommentaryCache,
    quotaChecker: () => {
      const client = getAiProviderManager();
      if (typeof client?.canRunFeature === "function") {
        return client.canRunFeature("commentary", "low");
      }
      return { allowed: true, provider: "custom" };
    },
  });
}

const commentaryQueue = createConfiguredCommentaryQueue();
let commentaryListenerRegistered = false;

export function enqueueBallCommentary(payload) {
  if (!payload?.ball) return false;
  return commentaryQueue.enqueue(payload.ball);
}

/**
 * Recovers recent pending commentary records after backend restarts.
 */
export async function reconcilePendingCommentary(matchId, { limit = 20 } = {}) {
  const pendingBalls = await Ball.find({
    matchId,
    commentaryStatus: "pending",
  })
    .sort({ seq: -1 })
    .limit(limit)
    .select("-__v -_id")
    .lean();

  // Enqueue oldest-first among recent pending deliveries
  let count = 0;
  for (const ball of pendingBalls.reverse()) {
    if (commentaryQueue.enqueue(ball)) {
      count += 1;
    }
  }
  return count;
}

export function initCommentaryListeners() {
  if (commentaryListenerRegistered) return;
  commentaryListenerRegistered = true;

  eventBus.on(EVENTS.BALL_CREATED, (payload) => {
    enqueueBallCommentary(payload);
  });
}

export { commentaryQueue };
