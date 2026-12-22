/**
 * Centralized AI provider, budget, and commentary batching configuration.
 * Reads credentials strictly from environment variables (never hardcoded or logged).
 */
export const DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1";
export const DEFAULT_AI_TIMEOUT_MS = 8000;
export const DEFAULT_AI_MAX_RETRIES = 2;
export const DEFAULT_AI_MAX_CONCURRENCY = 3;
export const DEFAULT_AI_PROVIDER_ORDER = ["gemini", "groq"];

export const DEFAULT_DAILY_REQUEST_LIMIT = 100;
export const DEFAULT_COMMENTARY_DAILY_LIMIT = 15;
export const DEFAULT_SUMMARY_DAILY_LIMIT = 10;
export const DEFAULT_ASK_DAILY_LIMIT = 20;
export const DEFAULT_MODERATION_RESERVE = 55;

export const DEFAULT_GEMINI_DAILY_REQUEST_LIMIT = 100;
export const DEFAULT_GEMINI_COMMENTARY_DAILY_LIMIT = 15;
export const DEFAULT_GEMINI_SUMMARY_DAILY_LIMIT = 10;
export const DEFAULT_GEMINI_ASK_DAILY_LIMIT = 20;
export const DEFAULT_GEMINI_MODERATION_RESERVE = 55;

export const DEFAULT_COMMENTARY_MODE = "batched";
export const DEFAULT_COMMENTARY_BATCH_SIZE = 6;
export const DEFAULT_COMMENTARY_BATCH_WINDOW_MS = 16_500;
export const DEFAULT_COMMENTARY_CACHE_MAX = 120;
export const MS_PER_DAY = 86_400_000;

function parseBoundedInt(rawValue, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (rawValue === undefined || rawValue === null || rawValue === "") {
    return fallback;
  }
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(parsed)));
}

function isValidHttpUrl(urlString) {
  if (!urlString) return false;
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function getGroqConfig() {
  return {
    provider: "groq",
    apiKey: process.env.GROQ_API_KEY?.trim() || "",
    model: process.env.GROQ_MODEL?.trim() || "",
    baseUrl: (process.env.GROQ_BASE_URL?.trim() || DEFAULT_GROQ_BASE_URL).replace(/\/+$/, ""),
    timeoutMs: Math.max(1000, Number(process.env.AI_TIMEOUT_MS) || DEFAULT_AI_TIMEOUT_MS),
    maxRetries: parseBoundedInt(process.env.AI_MAX_RETRIES, DEFAULT_AI_MAX_RETRIES, {
      min: 0,
      max: 5,
    }),
    maxConcurrency: parseBoundedInt(
      process.env.AI_MAX_CONCURRENCY,
      DEFAULT_AI_MAX_CONCURRENCY,
      { min: 1, max: 20 }
    ),
    supportsJsonMode: process.env.GROQ_SUPPORTS_JSON_MODE !== "false",
  };
}

export function getSecondaryAiConfig() {
  const baseUrl = (process.env.SECONDARY_AI_BASE_URL?.trim() || "").replace(/\/+$/, "");
  return {
    provider: process.env.SECONDARY_AI_PROVIDER?.trim() || "secondary",
    apiKey: process.env.SECONDARY_AI_API_KEY?.trim() || "",
    model: process.env.SECONDARY_AI_MODEL?.trim() || "",
    baseUrl,
    timeoutMs: Math.max(
      1000,
      Number(process.env.SECONDARY_AI_TIMEOUT_MS) ||
        Number(process.env.AI_TIMEOUT_MS) ||
        DEFAULT_AI_TIMEOUT_MS
    ),
    maxRetries: parseBoundedInt(process.env.SECONDARY_AI_MAX_RETRIES, 1, {
      min: 0,
      max: 3,
    }),
    supportsJsonMode: process.env.SECONDARY_AI_SUPPORTS_JSON_MODE !== "false",
  };
}

export function getGeminiConfig() {
  return {
    provider: "gemini",
    apiKey: process.env.GEMINI_API_KEY?.trim() || "",
    model: process.env.GEMINI_MODEL?.trim() || "",
    timeoutMs: Math.max(
      1000,
      Number(process.env.GEMINI_TIMEOUT_MS) ||
        Number(process.env.AI_TIMEOUT_MS) ||
        DEFAULT_AI_TIMEOUT_MS
    ),
    maxRetries: parseBoundedInt(
      process.env.GEMINI_MAX_RETRIES,
      parseBoundedInt(process.env.AI_MAX_RETRIES, DEFAULT_AI_MAX_RETRIES, {
        min: 0,
        max: 5,
      }),
      { min: 0, max: 5 }
    ),
    maxConcurrency: parseBoundedInt(
      process.env.GEMINI_MAX_CONCURRENCY,
      parseBoundedInt(process.env.AI_MAX_CONCURRENCY, DEFAULT_AI_MAX_CONCURRENCY, {
        min: 1,
        max: 20,
      }),
      { min: 1, max: 20 }
    ),
  };
}

export function isGeminiConfigured() {
  const cfg = getGeminiConfig();
  return Boolean(cfg.apiKey && cfg.model);
}

export function getAiProviderOrder() {
  const raw = String(process.env.AI_PROVIDER_ORDER || "")
    .trim()
    .toLowerCase();
  if (!raw) {
    return [...DEFAULT_AI_PROVIDER_ORDER];
  }
  const allowed = new Set(["gemini", "groq"]);
  const parsed = raw
    .split(",")
    .map((p) => p.trim())
    .filter((p) => allowed.has(p));
  const unique = [...new Set(parsed)];
  return unique.length > 0 ? unique : [...DEFAULT_AI_PROVIDER_ORDER];
}

export function isGroqConfigured() {
  const cfg = getGroqConfig();
  return Boolean(cfg.apiKey && cfg.model && isValidHttpUrl(cfg.baseUrl));
}

export function isSecondaryAiConfigured() {
  const cfg = getSecondaryAiConfig();
  return Boolean(cfg.apiKey && cfg.model && isValidHttpUrl(cfg.baseUrl));
}

export function isAnyAiConfigured() {
  return isGeminiConfigured() || isGroqConfigured() || isSecondaryAiConfigured();
}

export function getGeminiBudgetConfig() {
  const dailyRequestLimit = parseBoundedInt(
    process.env.GEMINI_DAILY_REQUEST_LIMIT,
    DEFAULT_GEMINI_DAILY_REQUEST_LIMIT,
    { min: 1, max: 1_000_000 }
  );
  const commentaryDailyLimit = parseBoundedInt(
    process.env.GEMINI_COMMENTARY_DAILY_LIMIT,
    DEFAULT_GEMINI_COMMENTARY_DAILY_LIMIT,
    { min: 0, max: dailyRequestLimit }
  );
  const summaryDailyLimit = parseBoundedInt(
    process.env.GEMINI_SUMMARY_DAILY_LIMIT,
    DEFAULT_GEMINI_SUMMARY_DAILY_LIMIT,
    { min: 0, max: dailyRequestLimit }
  );
  const askDailyLimit = parseBoundedInt(
    process.env.GEMINI_ASK_DAILY_LIMIT,
    DEFAULT_GEMINI_ASK_DAILY_LIMIT,
    { min: 0, max: dailyRequestLimit }
  );
  const defaultReserve = Math.min(
    dailyRequestLimit,
    Math.max(0, dailyRequestLimit - commentaryDailyLimit - summaryDailyLimit - askDailyLimit)
  );
  const moderationReserve = parseBoundedInt(
    process.env.GEMINI_MODERATION_RESERVE,
    defaultReserve,
    { min: 0, max: dailyRequestLimit }
  );
  const highPriorityReserve = Math.min(
    dailyRequestLimit,
    moderationReserve + Math.min(askDailyLimit, Math.max(0, dailyRequestLimit - moderationReserve))
  );

  return {
    dailyRequestLimit,
    commentaryDailyLimit,
    summaryDailyLimit,
    askDailyLimit,
    moderationReserve,
    highPriorityReserve,
    lowQuotaMinRequests: parseBoundedInt(process.env.AI_LOW_QUOTA_MIN_REQUESTS, 2, {
      min: 0,
      max: 10_000,
    }),
    minLowPriorityTokens: parseBoundedInt(process.env.AI_MIN_LOW_PRIORITY_TOKENS, 350, {
      min: 0,
      max: 100_000,
    }),
    freshnessMs: parseBoundedInt(process.env.AI_RATE_LIMIT_FRESHNESS_MS, 60_000, {
      min: 1_000,
      max: MS_PER_DAY,
    }),
    maxCooldownMs: parseBoundedInt(process.env.AI_MAX_COOLDOWN_MS, MS_PER_DAY, {
      min: 1_000,
      max: MS_PER_DAY,
    }),
    defaultDailyCooldownMs: parseBoundedInt(
      process.env.GEMINI_DEFAULT_DAILY_COOLDOWN_MS,
      3_600_000,
      { min: 5_000, max: MS_PER_DAY }
    ),
  };
}

export function getAiBudgetConfig() {
  const dailyRequestLimit = parseBoundedInt(
    process.env.AI_DAILY_REQUEST_LIMIT,
    DEFAULT_DAILY_REQUEST_LIMIT,
    { min: 1, max: 1_000_000 }
  );
  const commentaryDailyLimit = parseBoundedInt(
    process.env.AI_COMMENTARY_DAILY_LIMIT,
    DEFAULT_COMMENTARY_DAILY_LIMIT,
    { min: 0, max: dailyRequestLimit }
  );
  const summaryDailyLimit = parseBoundedInt(
    process.env.AI_SUMMARY_DAILY_LIMIT,
    DEFAULT_SUMMARY_DAILY_LIMIT,
    { min: 0, max: dailyRequestLimit }
  );
  const askDailyLimit = parseBoundedInt(
    process.env.AI_ASK_DAILY_LIMIT,
    DEFAULT_ASK_DAILY_LIMIT,
    { min: 0, max: dailyRequestLimit }
  );

  const defaultReserve = Math.min(
    dailyRequestLimit,
    Math.max(0, dailyRequestLimit - commentaryDailyLimit - summaryDailyLimit - askDailyLimit)
  );
  const moderationReserve = parseBoundedInt(
    process.env.AI_MODERATION_RESERVE,
    Math.max(defaultReserve, Math.min(dailyRequestLimit, DEFAULT_MODERATION_RESERVE === 55 && dailyRequestLimit === 100 ? 55 : defaultReserve)),
    { min: 0, max: dailyRequestLimit }
  );

  // Low-priority commentary & normal-priority summary cannot spend past the high-priority reserve.
  const highPriorityReserve = Math.min(
    dailyRequestLimit,
    moderationReserve + Math.min(askDailyLimit, Math.max(0, dailyRequestLimit - moderationReserve))
  );

  return {
    dailyRequestLimit,
    commentaryDailyLimit,
    summaryDailyLimit,
    askDailyLimit,
    moderationReserve,
    highPriorityReserve,
    lowQuotaMinRequests: parseBoundedInt(process.env.AI_LOW_QUOTA_MIN_REQUESTS, 2, {
      min: 0,
      max: 10_000,
    }),
    minLowPriorityTokens: parseBoundedInt(process.env.AI_MIN_LOW_PRIORITY_TOKENS, 350, {
      min: 0,
      max: 100_000,
    }),
    freshnessMs: parseBoundedInt(process.env.AI_RATE_LIMIT_FRESHNESS_MS, 60_000, {
      min: 1_000,
      max: MS_PER_DAY,
    }),
    maxCooldownMs: parseBoundedInt(process.env.AI_MAX_COOLDOWN_MS, MS_PER_DAY, {
      min: 1_000,
      max: MS_PER_DAY,
    }),
    defaultDailyCooldownMs: parseBoundedInt(
      process.env.AI_DEFAULT_DAILY_COOLDOWN_MS,
      3_600_000,
      { min: 5_000, max: MS_PER_DAY }
    ),
  };
}

export function getCommentaryConfig() {
  const rawMode = String(process.env.AI_COMMENTARY_MODE || DEFAULT_COMMENTARY_MODE)
    .trim()
    .toLowerCase();
  const mode = ["batched", "key_moments", "disabled"].includes(rawMode)
    ? rawMode
    : DEFAULT_COMMENTARY_MODE;

  const batchSize = parseBoundedInt(
    process.env.AI_COMMENTARY_BATCH_SIZE,
    DEFAULT_COMMENTARY_BATCH_SIZE,
    { min: 1, max: 20 }
  );
  const batchWindowMs = parseBoundedInt(
    process.env.AI_COMMENTARY_BATCH_WINDOW_MS,
    DEFAULT_COMMENTARY_BATCH_WINDOW_MS,
    { min: 0, max: 300_000 }
  );

  const budget = getAiBudgetConfig();
  const autoMinIntervalMs =
    budget.commentaryDailyLimit > 0
      ? Math.floor(MS_PER_DAY / budget.commentaryDailyLimit)
      : MS_PER_DAY;
  const minIntervalMs = parseBoundedInt(
    process.env.AI_COMMENTARY_MIN_INTERVAL_MS,
    autoMinIntervalMs,
    { min: 0, max: MS_PER_DAY }
  );

  return {
    mode,
    batchSize,
    batchWindowMs,
    minIntervalMs,
    cacheMaxEntries: parseBoundedInt(
      process.env.AI_COMMENTARY_CACHE_MAX,
      DEFAULT_COMMENTARY_CACHE_MAX,
      { min: 0, max: 1000 }
    ),
    maxQueueSize: parseBoundedInt(process.env.AI_COMMENTARY_MAX_QUEUE, 50, {
      min: 5,
      max: 500,
    }),
    maxWorkers: parseBoundedInt(process.env.AI_COMMENTARY_MAX_WORKERS, 2, {
      min: 1,
      max: 10,
    }),
  };
}
