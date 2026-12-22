import { GoogleGenAI } from "@google/genai";
import { getGeminiBudgetConfig, getGeminiConfig } from "../config/aiConfig.js";
import { parseResetDurationMs, parseRetryAfterMs } from "./groqClient.js";

export class GeminiClientError extends Error {
  constructor(
    code,
    message,
    { status = null, retryable = false, retryAfterMs = null } = {}
  ) {
    super(message);
    this.name = "GeminiClientError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
    this.provider = "gemini";
  }
}

function getUtcDateKey(nowMs = Date.now()) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function createEmptyDailyUsage(nowMs) {
  return {
    dateKey: getUtcDateKey(nowMs),
    total: 0,
    byFeature: {
      moderation: 0,
      ask: 0,
      summary: 0,
      commentary: 0,
      general: 0,
    },
    deferred: 0,
  };
}

function inferFeature(priority, explicitFeature) {
  if (explicitFeature) return explicitFeature;
  if (priority === "high") return "moderation";
  if (priority === "low") return "commentary";
  return "general";
}

function stripKeyFromMessage(message, apiKey) {
  const raw = String(message || "Gemini API error.");
  if (!apiKey) return raw;
  return raw.split(apiKey).join("[REDACTED]");
}

/**
 * Extracts HTTP status code and optional retry delay from `@google/genai` ApiError
 * or generic error payloads.
 */
function parseGeminiErrorDetails(err, maxCooldownMs = 86_400_000) {
  const statusCandidate = Number(err?.status ?? err?.statusCode ?? err?.code);
  const status =
    Number.isInteger(statusCandidate) && statusCandidate >= 400 && statusCandidate <= 599
      ? statusCandidate
      : null;

  const rawMsg = String(err?.message || "");
  const isRateLimit =
    status === 429 ||
    /RESOURCE_EXHAUSTED|quota\s+exceeded|rate\s+limit/i.test(rawMsg);
  const isAuthError =
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED/i.test(rawMsg);
  const isTimeout = err?.name === "AbortError" || /aborted|timed?\s*out/i.test(rawMsg);
  const isServerError = (status !== null && status >= 500) || /UNAVAILABLE|INTERNAL/i.test(rawMsg);
  const isDailyQuota =
    isRateLimit &&
    /per\s*day|daily|PerDay|requests?\s+per\s+day|RPD/i.test(rawMsg);

  let retryAfterMs = null;
  // Check JSON error details for Google RPC RetryInfo ("retryDelay":"32s")
  const retryMatch = rawMsg.match(/retry(?:Delay|\s+in)?["'\s:]+(\d+(?:\.\d+)?s|\d+(?:\.\d+)?m\d*(?:\.\d+)?s?|\d+ms)/i);
  if (retryMatch) {
    retryAfterMs = parseResetDurationMs(retryMatch[1], maxCooldownMs);
  }
  const headerRetryAfter = err?.headers?.get?.("retry-after") ?? err?.headers?.["retry-after"];
  if (!retryAfterMs && typeof headerRetryAfter === "string") {
    retryAfterMs = parseResetDurationMs(headerRetryAfter, maxCooldownMs);
  }

  return {
    status: isRateLimit ? 429 : status,
    isRateLimit,
    isDailyQuota,
    isAuthError,
    isTimeout,
    isServerError,
    retryAfterMs,
  };
}

/**
 * Converts OpenAI-style chat messages to Gemini `systemInstruction` + `contents`.
 */
export function mapMessagesToGeminiPayload(messages = []) {
  const systemParts = [];
  const contents = [];

  for (const msg of Array.isArray(messages) ? messages : []) {
    if (!msg || typeof msg.content !== "string") continue;
    if (msg.role === "system") {
      systemParts.push(msg.content);
    } else if (msg.role === "assistant" || msg.role === "model") {
      contents.push({ role: "model", parts: [{ text: msg.content }] });
    } else {
      contents.push({ role: "user", parts: [{ text: msg.content }] });
    }
  }

  if (contents.length === 0) {
    contents.push({ role: "user", parts: [{ text: "" }] });
  }

  return {
    systemInstruction: systemParts.length > 0 ? systemParts.join("\n\n") : undefined,
    contents,
  };
}

function defaultSdkFactory(apiKey) {
  return new GoogleGenAI({ apiKey });
}

/**
 * Official `@google/genai` Gemini client with:
 * - Bounded concurrency semaphore with priority queue (high > normal > low)
 * - UTC-day request budget tracking & priority reservation (never assumes unlimited API usage)
 * - Bounded retries honoring retry delays on transient 429/5xx/timeout
 * - Long cooldown protection on daily quota exhaustion (RESOURCE_EXHAUSTED / RPD)
 * - Circuit breaker for repeated outages
 * - Zero API key leakage in logs, errors, or status payloads
 */
export class GeminiClient {
  constructor({
    getConfig = getGeminiConfig,
    getBudgetConfig = getGeminiBudgetConfig,
    sdkFactory = defaultSdkFactory,
    now = () => Date.now(),
    maxQueue = 30,
    circuitBreakerThreshold = 3,
    circuitBreakerBaseMs = 30_000,
    circuitBreakerMaxMs = 300_000,
  } = {}) {
    this.getConfig = getConfig;
    this.getBudgetConfig = getBudgetConfig;
    this.sdkFactory = sdkFactory;
    this.now = now;
    this.maxQueue = maxQueue;
    this.circuitBreakerThreshold = Math.max(1, circuitBreakerThreshold);
    this.circuitBreakerBaseMs = Math.max(1_000, circuitBreakerBaseMs);
    this.circuitBreakerMaxMs = Math.max(this.circuitBreakerBaseMs, circuitBreakerMaxMs);

    this.inFlight = 0;
    this.queue = [];
    this.cachedSdkKey = null;
    this.cachedSdk = null;

    const nowMs = this.now();
    this.cooldownUntilMs = 0;
    this.outageUntilMs = 0;
    this.consecutiveFailures = 0;
    this.lastFailureCode = null;
    this.lastFailureAtMs = 0;
    this.lastSuccessAtMs = 0;
    this.lastLatencyMs = null;
    this.lastUsage = null;
    this.dailyUsage = createEmptyDailyUsage(nowMs);
  }

  _getSdk(apiKey) {
    if (this.cachedSdk && this.cachedSdkKey === apiKey) {
      return this.cachedSdk;
    }
    this.cachedSdkKey = apiKey;
    this.cachedSdk = this.sdkFactory(apiKey);
    return this.cachedSdk;
  }

  hasConfiguredProvider() {
    const cfg = this.getConfig();
    return Boolean(cfg?.apiKey && cfg?.model);
  }

  _rollDailyUsageIfNeeded() {
    const nowMs = this.now();
    const todayKey = getUtcDateKey(nowMs);
    if (this.dailyUsage.dateKey !== todayKey) {
      this.dailyUsage = createEmptyDailyUsage(nowMs);
    }
    return this.dailyUsage;
  }

  _evaluateBudget({ feature, priority }, budgetCfg) {
    const usage = this._rollDailyUsageIfNeeded();
    const remaining = Math.max(0, budgetCfg.dailyRequestLimit - usage.total);

    if (remaining <= 0) {
      return {
        allowed: false,
        code: "AI_DAILY_BUDGET_EXHAUSTED",
        reason: `Daily Gemini request budget (${budgetCfg.dailyRequestLimit}) reached.`,
      };
    }

    if (feature === "commentary" || priority === "low") {
      if (budgetCfg.commentaryDailyLimit <= 0) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: "Gemini commentary budget disabled to reserve quota for moderation and Ask.",
        };
      }
      if (usage.byFeature.commentary >= budgetCfg.commentaryDailyLimit) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Daily Gemini commentary budget (${budgetCfg.commentaryDailyLimit}) reached.`,
        };
      }
      if (remaining <= budgetCfg.highPriorityReserve) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Remaining Gemini quota (${remaining}) reserved for moderation and Ask the Match.`,
        };
      }
    } else if (feature === "summary") {
      if (budgetCfg.summaryDailyLimit <= 0) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: "Gemini innings summary budget disabled.",
        };
      }
      if (usage.byFeature.summary >= budgetCfg.summaryDailyLimit) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Daily Gemini summary budget (${budgetCfg.summaryDailyLimit}) reached.`,
        };
      }
      if (remaining <= budgetCfg.moderationReserve) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Remaining Gemini quota (${remaining}) reserved for chat moderation.`,
        };
      }
    } else if (feature === "ask") {
      if (budgetCfg.askDailyLimit <= 0) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: "Gemini Ask budget disabled; using grounded fallback or secondary provider.",
        };
      }
      if (usage.byFeature.ask >= budgetCfg.askDailyLimit) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Daily Gemini Ask budget (${budgetCfg.askDailyLimit}) reached.`,
        };
      }
      if (remaining <= budgetCfg.moderationReserve) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Remaining Gemini quota (${remaining}) reserved for chat moderation.`,
        };
      }
    }

    return { allowed: true, code: null, reason: null };
  }

  _recordUsage(feature) {
    const usage = this._rollDailyUsageIfNeeded();
    usage.total += 1;
    const key = Object.prototype.hasOwnProperty.call(usage.byFeature, feature)
      ? feature
      : "general";
    usage.byFeature[key] += 1;
  }

  _recordFailure(err, { isOutage, isRateLimit, isDailyQuota, retryAfterMs }, budgetCfg) {
    const nowMs = this.now();
    this.lastFailureAtMs = nowMs;
    this.lastFailureCode = err?.code || "GEMINI_ERROR";

    if (isOutage) {
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= this.circuitBreakerThreshold) {
        const exponent = this.consecutiveFailures - this.circuitBreakerThreshold;
        const durationMs = Math.min(
          this.circuitBreakerMaxMs,
          this.circuitBreakerBaseMs * Math.pow(2, Math.min(4, exponent))
        );
        this.outageUntilMs = Math.max(this.outageUntilMs, nowMs + durationMs);
      }
    }

    if (isRateLimit) {
      const cooldownMs =
        retryAfterMs ?? (isDailyQuota ? budgetCfg.defaultDailyCooldownMs : 60_000);
      this.cooldownUntilMs = Math.max(this.cooldownUntilMs, nowMs + cooldownMs);
    }
  }

  _recordSuccess(latencyMs, usageMetadata) {
    this.consecutiveFailures = 0;
    this.outageUntilMs = 0;
    this.lastSuccessAtMs = this.now();
    this.lastLatencyMs = latencyMs;
    this.lastUsage = usageMetadata || null;
  }

  isLowQuota() {
    const nowMs = this.now();
    if (nowMs < this.cooldownUntilMs || nowMs < this.outageUntilMs) return true;
    const budgetCfg = this.getBudgetConfig();
    const usage = this._rollDailyUsageIfNeeded();
    return usage.total >= budgetCfg.dailyRequestLimit;
  }

  canRunFeature(feature = "commentary", priority = "low") {
    if (!this.hasConfiguredProvider()) {
      return { allowed: false, provider: null, reason: "unconfigured" };
    }
    const nowMs = this.now();
    if (nowMs < this.cooldownUntilMs) {
      return { allowed: false, provider: null, reason: "cooldown" };
    }
    if (nowMs < this.outageUntilMs) {
      return { allowed: false, provider: null, reason: "outage" };
    }
    const budgetCfg = this.getBudgetConfig();
    const check = this._evaluateBudget({ feature, priority }, budgetCfg);
    if (!check.allowed) {
      return { allowed: false, provider: null, reason: check.code };
    }
    return { allowed: true, provider: "gemini" };
  }

  getQuotaStatus() {
    const nowMs = this.now();
    const cfg = this.getConfig();
    const budgetCfg = this.getBudgetConfig();
    const usage = this._rollDailyUsageIfNeeded();
    const configured = this.hasConfiguredProvider();
    const cooldownActive = nowMs < this.cooldownUntilMs;
    const outageActive = nowMs < this.outageUntilMs;

    let status = "healthy";
    if (!configured) status = "unconfigured";
    else if (outageActive) status = "outage";
    else if (cooldownActive) status = "cooldown";
    else if (usage.total >= budgetCfg.dailyRequestLimit) status = "exhausted";
    else if (this.consecutiveFailures > 0) status = "degraded";

    return {
      provider: "gemini",
      configured,
      status,
      model: cfg?.model || null,
      inFlight: this.inFlight,
      queued: this.queue.length,
      cooldownActive,
      cooldownRemainingMs: Math.max(0, this.cooldownUntilMs - nowMs),
      outageActive,
      outageRemainingMs: Math.max(0, this.outageUntilMs - nowMs),
      consecutiveFailures: this.consecutiveFailures,
      lastFailureCode: this.lastFailureCode,
      lastFailureAt: this.lastFailureAtMs ? new Date(this.lastFailureAtMs).toISOString() : null,
      lastSuccessAt: this.lastSuccessAtMs ? new Date(this.lastSuccessAtMs).toISOString() : null,
      lastLatencyMs: this.lastLatencyMs,
      lastUsage: this.lastUsage,
      lowQuota: this.isLowQuota(),
      dailyUsage: {
        dateKey: usage.dateKey,
        total: usage.total,
        remaining: Math.max(0, budgetCfg.dailyRequestLimit - usage.total),
        limit: budgetCfg.dailyRequestLimit,
        byFeature: { ...usage.byFeature },
        deferred: usage.deferred,
      },
      budget: {
        dailyRequestLimit: budgetCfg.dailyRequestLimit,
        commentaryDailyLimit: budgetCfg.commentaryDailyLimit,
        summaryDailyLimit: budgetCfg.summaryDailyLimit,
        askDailyLimit: budgetCfg.askDailyLimit,
        moderationReserve: budgetCfg.moderationReserve,
        highPriorityReserve: budgetCfg.highPriorityReserve,
      },
    };
  }

  resetRuntimeState() {
    const nowMs = this.now();
    this.cooldownUntilMs = 0;
    this.outageUntilMs = 0;
    this.consecutiveFailures = 0;
    this.lastFailureCode = null;
    this.lastFailureAtMs = 0;
    this.lastSuccessAtMs = 0;
    this.lastLatencyMs = null;
    this.lastUsage = null;
    this.dailyUsage = createEmptyDailyUsage(nowMs);
  }

  _acquire(maxConcurrency, priority = "normal") {
    if (this.inFlight < maxConcurrency) {
      this.inFlight += 1;
      return Promise.resolve();
    }

    if (this.queue.length >= this.maxQueue) {
      return Promise.reject(
        new GeminiClientError("AI_QUEUE_FULL", "Gemini request queue is temporarily full.", {
          retryable: true,
        })
      );
    }

    const rank = priority === "high" ? 0 : priority === "low" ? 2 : 1;
    return new Promise((resolve) => {
      const entry = { resolve, rank };
      const insertIdx = this.queue.findIndex((item) => item.rank > rank);
      if (insertIdx === -1) this.queue.push(entry);
      else this.queue.splice(insertIdx, 0, entry);
    });
  }

  _release(maxConcurrency) {
    this.inFlight = Math.max(0, this.inFlight - 1);
    while (this.inFlight < maxConcurrency && this.queue.length > 0) {
      const next = this.queue.shift();
      this.inFlight += 1;
      next.resolve();
    }
  }

  /**
   * Lists models available to the configured Gemini API key (never exposes key).
   */
  async listModels() {
    const cfg = this.getConfig();
    if (!cfg?.apiKey) {
      throw new GeminiClientError(
        "GEMINI_NOT_CONFIGURED",
        "GEMINI_API_KEY must be configured in backend/.env.",
        { retryable: false }
      );
    }

    const ai = this._getSdk(cfg.apiKey);
    const pager = await ai.models.list();
    const models = [];

    const collect = (item) => {
      if (!item?.name) return;
      const methods = Array.isArray(item.supportedActions)
        ? item.supportedActions
        : Array.isArray(item.supportedGenerationMethods)
        ? item.supportedGenerationMethods
        : [];
      const supportsGenerate =
        methods.length === 0 || methods.includes("generateContent");
      if (!supportsGenerate) return;
      models.push({
        id: String(item.name).replace(/^models\//, ""),
        displayName: item.displayName || null,
        inputTokenLimit: item.inputTokenLimit ?? null,
        outputTokenLimit: item.outputTokenLimit ?? null,
        supportedActions: methods,
      });
    };

    if (pager && typeof pager[Symbol.asyncIterator] === "function") {
      for await (const item of pager) {
        collect(item);
      }
    } else if (Array.isArray(pager)) {
      for (const item of pager) {
        collect(item);
      }
    } else if (Array.isArray(pager?.page)) {
      for (const item of pager.page) {
        collect(item);
      }
    }

    return models;
  }

  async chatCompletion({
    messages,
    temperature = 0.2,
    maxTokens = 120,
    jsonMode = false,
    priority = "normal",
    feature = null,
    timeoutMs: timeoutOverride = null,
    maxRetries: maxRetriesOverride = null,
  }) {
    const cfg = this.getConfig();
    const budgetCfg = this.getBudgetConfig();
    const effectiveFeature = inferFeature(priority, feature);

    if (!cfg?.apiKey || !cfg?.model) {
      throw new GeminiClientError(
        "GEMINI_NOT_CONFIGURED",
        "GEMINI_API_KEY and GEMINI_MODEL must be configured in backend/.env.",
        { retryable: false }
      );
    }

    const nowMs = this.now();
    if (nowMs < this.cooldownUntilMs) {
      if (priority === "low") {
        this._rollDailyUsageIfNeeded().deferred += 1;
        throw new GeminiClientError(
          "AI_QUOTA_DEFERRED",
          "Low-priority Gemini request deferred during rate-limit cooldown.",
          { retryable: false }
        );
      }
      throw new GeminiClientError(
        "GEMINI_HTTP_429",
        "Gemini API is in rate-limit cooldown.",
        { status: 429, retryable: false, retryAfterMs: this.cooldownUntilMs - nowMs }
      );
    }

    if (nowMs < this.outageUntilMs) {
      throw new GeminiClientError(
        "AI_CIRCUIT_OPEN",
        "Gemini API circuit breaker is open after repeated outages.",
        { retryable: false, retryAfterMs: this.outageUntilMs - nowMs }
      );
    }

    const budgetCheck = this._evaluateBudget(
      { feature: effectiveFeature, priority },
      budgetCfg
    );
    if (!budgetCheck.allowed) {
      this._rollDailyUsageIfNeeded().deferred += 1;
      throw new GeminiClientError(budgetCheck.code, budgetCheck.reason, {
        retryable: false,
      });
    }

    const effectiveTimeoutMs =
      Number.isFinite(timeoutOverride) && timeoutOverride > 0
        ? Math.max(500, timeoutOverride)
        : cfg.timeoutMs;
    const effectiveMaxRetries =
      Number.isInteger(maxRetriesOverride) && maxRetriesOverride >= 0
        ? Math.min(5, maxRetriesOverride)
        : priority === "low"
        ? 0
        : cfg.maxRetries;

    const { systemInstruction, contents } = mapMessagesToGeminiPayload(messages);
    const ai = this._getSdk(cfg.apiKey);

    await this._acquire(cfg.maxConcurrency, priority);
    try {
      let lastError = null;

      for (let attempt = 0; attempt <= effectiveMaxRetries; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);
        const startedAt = this.now();
        let nextDelayMs = null;

        try {
          this._recordUsage(effectiveFeature);

          const genConfig = {
            temperature,
            maxOutputTokens: maxTokens,
            abortSignal: controller.signal,
          };
          if (systemInstruction) {
            genConfig.systemInstruction = systemInstruction;
          }
          if (jsonMode) {
            genConfig.responseMimeType = "application/json";
          }

          const response = await ai.models.generateContent({
            model: cfg.model,
            contents,
            config: genConfig,
          });

          const text =
            typeof response?.text === "string"
              ? response.text
              : response?.candidates?.[0]?.content?.parts
                  ?.map((p) => p?.text || "")
                  .join("") || "";

          if (!text.trim()) {
            throw new GeminiClientError(
              "GEMINI_EMPTY_RESPONSE",
              "Gemini API returned an empty completion.",
              { retryable: false }
            );
          }

          const latencyMs = this.now() - startedAt;
          const usage = response?.usageMetadata
            ? {
                prompt_tokens: response.usageMetadata.promptTokenCount ?? null,
                completion_tokens: response.usageMetadata.candidatesTokenCount ?? null,
                total_tokens: response.usageMetadata.totalTokenCount ?? null,
              }
            : null;

          this._recordSuccess(latencyMs, usage);

          return {
            content: text.trim(),
            model: response?.modelVersion || cfg.model,
            provider: "gemini",
            latencyMs,
            usage,
          };
        } catch (err) {
          if (err instanceof GeminiClientError) {
            lastError = err;
            if (!err.retryable || attempt === effectiveMaxRetries) throw err;
          } else {
            const info = parseGeminiErrorDetails(err, budgetCfg.maxCooldownMs);
            const longCooldown = info.retryAfterMs !== null && info.retryAfterMs > 10_000;
            const retryable =
              !info.isAuthError &&
              !info.isDailyQuota &&
              !longCooldown &&
              (info.isRateLimit || info.isServerError || info.isTimeout || info.status === null);

            const code = info.isTimeout
              ? "GEMINI_TIMEOUT"
              : info.isRateLimit
              ? "GEMINI_HTTP_429"
              : info.isAuthError
              ? `GEMINI_HTTP_${info.status || 401}`
              : info.status
              ? `GEMINI_HTTP_${info.status}`
              : "GEMINI_NETWORK_ERROR";

            const safeMessage = info.isTimeout
              ? `Gemini API request timed out after ${effectiveTimeoutMs}ms.`
              : stripKeyFromMessage(err?.message || "Gemini API request failed.", cfg.apiKey);

            const wrapped = new GeminiClientError(code, safeMessage, {
              status: info.status,
              retryable,
              retryAfterMs: info.retryAfterMs,
            });

            this._recordFailure(
              wrapped,
              {
                isOutage: info.isServerError || info.isTimeout || (!info.status && !info.isRateLimit),
                isRateLimit: info.isRateLimit,
                isDailyQuota: info.isDailyQuota,
                retryAfterMs: info.retryAfterMs,
              },
              budgetCfg
            );

            lastError = wrapped;
            nextDelayMs =
              info.retryAfterMs && info.retryAfterMs <= 10_000
                ? parseRetryAfterMs(String(info.retryAfterMs / 1000), 10_000)
                : null;

            if (!wrapped.retryable || attempt === effectiveMaxRetries) {
              throw wrapped;
            }
          }
        } finally {
          clearTimeout(timer);
        }

        const delayMs =
          nextDelayMs !== null
            ? nextDelayMs
            : Math.min(2000, 200 * Math.pow(2, attempt));
        await new Promise((r) => setTimeout(r, delayMs));
      }

      throw lastError || new GeminiClientError("GEMINI_FAILED", "Gemini API request failed.");
    } finally {
      this._release(cfg.maxConcurrency);
    }
  }
}

const defaultGeminiClient = new GeminiClient();
let activeGeminiClient = defaultGeminiClient;

export function getGeminiClient() {
  return activeGeminiClient;
}

export function setGeminiClient(client) {
  activeGeminiClient = client;
}

export function resetGeminiClient() {
  activeGeminiClient = defaultGeminiClient;
}

export function isGeminiClientOverridden() {
  return activeGeminiClient !== defaultGeminiClient;
}

export default defaultGeminiClient;
