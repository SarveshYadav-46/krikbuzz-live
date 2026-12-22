import {
  getAiBudgetConfig,
  getGroqConfig,
  getSecondaryAiConfig,
} from "../config/aiConfig.js";

export class GroqClientError extends Error {
  constructor(
    code,
    message,
    { status = null, retryable = false, retryAfterMs = null, provider = null } = {}
  ) {
    super(message);
    this.name = "GroqClientError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
    this.provider = provider;
  }
}

/**
 * Parses an HTTP Retry-After header (seconds or HTTP date) into milliseconds,
 * bounded safely so a huge header cannot block workers indefinitely.
 */
export function parseRetryAfterMs(headerValue, maxMs = 10_000) {
  if (!headerValue || typeof headerValue !== "string") return null;
  const trimmed = headerValue.trim();

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const ms = Math.ceil(Number(trimmed) * 1000);
    return Math.min(maxMs, Math.max(100, ms));
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diff = parsedDate - Date.now();
    if (diff > 0) {
      return Math.min(maxMs, Math.max(100, diff));
    }
  }
  return null;
}

/**
 * Parses provider reset headers including Groq duration strings like
 * "2m59.56s", "14h23m10s", "500ms", plain numeric seconds, or HTTP dates.
 */
export function parseResetDurationMs(headerValue, maxMs = 86_400_000) {
  if (!headerValue || typeof headerValue !== "string") return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  // Match compound Go-style duration strings used by Groq (e.g., "14h23m10.5s", "500ms")
  if (/(?:h|m|s)/i.test(trimmed) && /^(?:\d+(?:\.\d+)?(?:ms|h|m|s))+$/i.test(trimmed)) {
    let totalMs = 0;
    const tokenPattern = /(\d+(?:\.\d+)?)(ms|h|m|s)/gi;
    let match;
    while ((match = tokenPattern.exec(trimmed)) !== null) {
      const value = Number(match[1]);
      const unit = match[2].toLowerCase();
      if (unit === "h") totalMs += value * 3_600_000;
      else if (unit === "m") totalMs += value * 60_000;
      else if (unit === "s") totalMs += value * 1000;
      else if (unit === "ms") totalMs += value;
    }
    if (totalMs > 0) {
      return Math.min(maxMs, Math.max(100, Math.ceil(totalMs)));
    }
    return null;
  }

  return parseRetryAfterMs(trimmed, maxMs);
}

function parseOptionalNumber(raw) {
  if (raw === null || raw === undefined || raw === "") return NaN;
  const num = Number(raw);
  return Number.isFinite(num) ? num : NaN;
}

function extractRateLimitHeaders(headers, nowMs = Date.now()) {
  if (!headers || typeof headers.get !== "function") return null;
  const info = {
    remainingRequests: headers.get("x-ratelimit-remaining-requests"),
    remainingTokens: headers.get("x-ratelimit-remaining-tokens"),
    limitRequests: headers.get("x-ratelimit-limit-requests"),
    limitTokens: headers.get("x-ratelimit-limit-tokens"),
    resetRequests: headers.get("x-ratelimit-reset-requests"),
    resetTokens: headers.get("x-ratelimit-reset-tokens"),
  };
  const hasAny = Object.values(info).some((v) => v !== null && v !== undefined);
  return hasAny ? { ...info, capturedAt: new Date(nowMs).toISOString() } : null;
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
    failovers: 0,
  };
}

function inferFeature(priority, explicitFeature) {
  if (explicitFeature) return explicitFeature;
  if (priority === "high") return "moderation";
  if (priority === "low") return "commentary";
  return "general";
}

function createProviderState(nowMs) {
  return {
    lastRateLimit: null,
    rateLimitCapturedAtMs: 0,
    rateLimitResetAtMs: 0,
    cooldownUntilMs: 0,
    outageUntilMs: 0,
    consecutiveFailures: 0,
    lastFailureCode: null,
    lastFailureAtMs: 0,
    lastSuccessAtMs: 0,
    dailyUsage: createEmptyDailyUsage(nowMs),
  };
}

function isProviderConfigured(cfg) {
  return Boolean(cfg && cfg.apiKey && cfg.model && cfg.baseUrl);
}

/**
 * Multi-provider OpenAI-compatible AI client with:
 * - Bounded concurrency semaphore with priority queue (high > normal > low)
 * - UTC-day request budget tracking & priority reservation (protects moderation & Ask)
 * - Accurate reset/Retry-After parsing (separates short sleep delay from long RPD cooldown)
 * - Outage circuit breaker with automatic recovery
 * - Optional secondary LLM provider failover
 * - Zero credential exposure in logs or error messages
 */
export class GroqClient {
  constructor({
    fetchImpl = globalThis.fetch,
    getConfig = getGroqConfig,
    getSecondaryConfig = null,
    getBudgetConfig = getAiBudgetConfig,
    now = () => Date.now(),
    maxQueue = 30,
    circuitBreakerThreshold = 3,
    circuitBreakerBaseMs = 30_000,
    circuitBreakerMaxMs = 300_000,
  } = {}) {
    this.fetchImpl = fetchImpl;
    this.getConfig = getConfig;
    // Only read env secondary config by default when using the real primary config
    this.getSecondaryConfig =
      getSecondaryConfig !== null
        ? getSecondaryConfig
        : getConfig === getGroqConfig
        ? getSecondaryAiConfig
        : () => null;
    this.getBudgetConfig = getBudgetConfig;
    this.now = now;
    this.maxQueue = maxQueue;
    this.circuitBreakerThreshold = Math.max(1, circuitBreakerThreshold);
    this.circuitBreakerBaseMs = Math.max(1_000, circuitBreakerBaseMs);
    this.circuitBreakerMaxMs = Math.max(this.circuitBreakerBaseMs, circuitBreakerMaxMs);

    this.inFlight = 0;
    this.queue = [];

    const nowMs = this.now();
    this.primaryState = createProviderState(nowMs);
    this.secondaryState = createProviderState(nowMs);
  }

  // Compatibility getters/setters mapped to primary provider state
  get lastRateLimit() {
    return this.primaryState.lastRateLimit;
  }
  set lastRateLimit(value) {
    this.primaryState.lastRateLimit = value;
  }

  get rateLimitCapturedAtMs() {
    return this.primaryState.rateLimitCapturedAtMs;
  }
  set rateLimitCapturedAtMs(value) {
    this.primaryState.rateLimitCapturedAtMs = value;
  }

  get cooldownUntilMs() {
    return this.primaryState.cooldownUntilMs;
  }
  set cooldownUntilMs(value) {
    this.primaryState.cooldownUntilMs = value;
    if (value === 0) {
      this.primaryState.rateLimitResetAtMs = 0;
    }
  }

  _rollDailyUsageIfNeeded(state) {
    const nowMs = this.now();
    const todayKey = getUtcDateKey(nowMs);
    if (state.dailyUsage.dateKey !== todayKey) {
      state.dailyUsage = createEmptyDailyUsage(nowMs);
      // Clear stale daily cooldown/rate-limit snapshots across UTC day rollover
      if (state.lastRateLimit) {
        const remReq = parseOptionalNumber(state.lastRateLimit.remainingRequests);
        if (!Number.isNaN(remReq) && remReq <= 0 && nowMs >= state.cooldownUntilMs) {
          state.lastRateLimit = null;
          state.rateLimitResetAtMs = 0;
        }
      }
    }
    return state.dailyUsage;
  }

  _getEffectiveRemainingRequests(state, budgetCfg) {
    const usage = this._rollDailyUsageIfNeeded(state);
    const localRemaining = Math.max(0, budgetCfg.dailyRequestLimit - usage.total);
    const nowMs = this.now();

    if (!state.lastRateLimit) return localRemaining;

    const withinWindow =
      state.rateLimitResetAtMs > 0
        ? nowMs < state.rateLimitResetAtMs
        : nowMs - state.rateLimitCapturedAtMs <= budgetCfg.freshnessMs;

    if (!withinWindow) return localRemaining;

    const providerRemaining = parseOptionalNumber(state.lastRateLimit.remainingRequests);
    if (Number.isNaN(providerRemaining)) return localRemaining;

    return Math.max(0, Math.min(localRemaining, Math.floor(providerRemaining)));
  }

  _evaluateBudget(state, { feature, priority }, budgetCfg) {
    const usage = this._rollDailyUsageIfNeeded(state);
    const effectiveRemaining = this._getEffectiveRemainingRequests(state, budgetCfg);
    const localRemaining = Math.max(0, budgetCfg.dailyRequestLimit - usage.total);

    if (localRemaining <= 0) {
      return {
        allowed: false,
        code: "AI_DAILY_BUDGET_EXHAUSTED",
        reason: `Daily AI request budget (${budgetCfg.dailyRequestLimit}) reached.`,
      };
    }

    if (feature === "commentary" || priority === "low") {
      if (budgetCfg.commentaryDailyLimit <= 0) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: "AI commentary budget is disabled to reserve quota for moderation and Ask.",
        };
      }
      if (usage.byFeature.commentary >= budgetCfg.commentaryDailyLimit) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Daily commentary AI budget (${budgetCfg.commentaryDailyLimit}) reached; reserving remaining quota.`,
        };
      }
      if (effectiveRemaining <= budgetCfg.highPriorityReserve) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Remaining quota (${effectiveRemaining}) reserved for moderation and Ask the Match.`,
        };
      }
    } else if (feature === "summary") {
      if (budgetCfg.summaryDailyLimit <= 0) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: "AI innings summary budget is disabled to reserve quota for moderation.",
        };
      }
      if (usage.byFeature.summary >= budgetCfg.summaryDailyLimit) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Daily summary AI budget (${budgetCfg.summaryDailyLimit}) reached.`,
        };
      }
      if (effectiveRemaining <= budgetCfg.moderationReserve) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Remaining quota (${effectiveRemaining}) reserved for chat moderation.`,
        };
      }
    } else if (feature === "ask") {
      if (budgetCfg.askDailyLimit <= 0) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: "AI Ask classifier budget disabled; using grounded rule fallback.",
        };
      }
      if (usage.byFeature.ask >= budgetCfg.askDailyLimit) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Daily Ask AI budget (${budgetCfg.askDailyLimit}) reached; using grounded rule fallback.`,
        };
      }
      if (effectiveRemaining <= budgetCfg.moderationReserve) {
        return {
          allowed: false,
          code: "AI_QUOTA_DEFERRED",
          reason: `Remaining quota (${effectiveRemaining}) reserved for chat moderation.`,
        };
      }
    }

    return { allowed: true, code: null, reason: null };
  }

  _isProviderLowQuota(
    state,
    { minRequests = 2, minTokens = 250, freshnessMs = 60_000 } = {}
  ) {
    const nowMs = this.now();
    if (nowMs < state.cooldownUntilMs || nowMs < state.outageUntilMs) {
      return true;
    }

    const budgetCfg = this.getBudgetConfig();
    const usage = this._rollDailyUsageIfNeeded(state);
    if (usage.total >= budgetCfg.dailyRequestLimit) {
      return true;
    }

    if (!state.lastRateLimit) return false;

    const withinWindow =
      state.rateLimitResetAtMs > 0
        ? nowMs < state.rateLimitResetAtMs
        : nowMs - state.rateLimitCapturedAtMs <= freshnessMs;
    if (!withinWindow) {
      return false;
    }

    const remReq = parseOptionalNumber(state.lastRateLimit.remainingRequests);
    const remTok = parseOptionalNumber(state.lastRateLimit.remainingTokens);

    if (!Number.isNaN(remReq) && remReq <= minRequests) return true;
    if (!Number.isNaN(remTok) && remTok < minTokens) return true;
    return false;
  }

  /**
   * Returns true when recent rate-limit headers, cooldown, circuit breaker, or
   * daily budget indicate remaining quota should be reserved for high-priority calls.
   */
  isLowQuota(options = {}) {
    const budgetCfg = this.getBudgetConfig();
    return this._isProviderLowQuota(this.primaryState, {
      minRequests: options.minRequests ?? budgetCfg.lowQuotaMinRequests,
      minTokens: options.minTokens ?? 250,
      freshnessMs: options.freshnessMs ?? budgetCfg.freshnessMs,
    });
  }

  _recordUsage(state, feature) {
    const usage = this._rollDailyUsageIfNeeded(state);
    usage.total += 1;
    const key = Object.prototype.hasOwnProperty.call(usage.byFeature, feature)
      ? feature
      : "general";
    usage.byFeature[key] += 1;
  }

  _recordFailure(state, err, budgetCfg) {
    const nowMs = this.now();
    state.lastFailureAtMs = nowMs;
    state.lastFailureCode = err?.code || "UNKNOWN";

    // Only outage-like failures trip the circuit breaker (not 400/401/403/429 quota)
    const isOutageFailure =
      (err?.status !== null && err?.status >= 500) ||
      err?.code === "GROQ_TIMEOUT" ||
      err?.code === "GROQ_NETWORK_ERROR";

    if (isOutageFailure) {
      state.consecutiveFailures += 1;
      if (state.consecutiveFailures >= this.circuitBreakerThreshold) {
        const exponent = state.consecutiveFailures - this.circuitBreakerThreshold;
        const durationMs = Math.min(
          this.circuitBreakerMaxMs,
          this.circuitBreakerBaseMs * Math.pow(2, Math.min(4, exponent))
        );
        state.outageUntilMs = Math.max(state.outageUntilMs, nowMs + durationMs);
      }
    }

    if (err?.status === 429 && err?.retryAfterMs) {
      state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + err.retryAfterMs);
    }

    if (err?.status === 429 && !err?.retryAfterMs) {
      const remReq = parseOptionalNumber(state.lastRateLimit?.remainingRequests);
      if (!Number.isNaN(remReq) && remReq <= 0) {
        state.cooldownUntilMs = Math.max(
          state.cooldownUntilMs,
          nowMs + budgetCfg.defaultDailyCooldownMs
        );
      }
    }
  }

  _recordSuccess(state) {
    const nowMs = this.now();
    state.consecutiveFailures = 0;
    state.outageUntilMs = 0;
    state.lastSuccessAtMs = nowMs;
  }

  _buildProviderStatus(label, cfg, state, budgetCfg) {
    const nowMs = this.now();
    const usage = this._rollDailyUsageIfNeeded(state);
    return {
      provider: label,
      configured: isProviderConfigured(cfg),
      model: cfg?.model || null,
      cooldownActive: nowMs < state.cooldownUntilMs,
      cooldownRemainingMs: Math.max(0, state.cooldownUntilMs - nowMs),
      outageActive: nowMs < state.outageUntilMs,
      outageRemainingMs: Math.max(0, state.outageUntilMs - nowMs),
      consecutiveFailures: state.consecutiveFailures,
      lastFailureCode: state.lastFailureCode,
      lowQuota: this._isProviderLowQuota(state, {
        minRequests: budgetCfg.lowQuotaMinRequests,
        minTokens: 250,
        freshnessMs: budgetCfg.freshnessMs,
      }),
      dailyUsage: {
        dateKey: usage.dateKey,
        total: usage.total,
        remaining: Math.max(0, budgetCfg.dailyRequestLimit - usage.total),
        limit: budgetCfg.dailyRequestLimit,
        byFeature: { ...usage.byFeature },
        deferred: usage.deferred,
        failovers: usage.failovers,
      },
      lastRateLimit: state.lastRateLimit,
    };
  }

  getQuotaStatus() {
    const budgetCfg = this.getBudgetConfig();
    const primaryCfg = this.getConfig();
    const secondaryCfg = this.getSecondaryConfig();
    const primaryStatus = this._buildProviderStatus(
      primaryCfg?.provider || "groq",
      primaryCfg,
      this.primaryState,
      budgetCfg
    );
    const secondaryStatus = this._buildProviderStatus(
      secondaryCfg?.provider || "secondary",
      secondaryCfg,
      this.secondaryState,
      budgetCfg
    );

    return {
      inFlight: this.inFlight,
      queued: this.queue.length,
      cooldownActive: primaryStatus.cooldownActive,
      cooldownRemainingMs: primaryStatus.cooldownRemainingMs,
      outageActive: primaryStatus.outageActive,
      lowQuota: primaryStatus.lowQuota,
      lastRateLimit: primaryStatus.lastRateLimit,
      dailyUsage: primaryStatus.dailyUsage,
      budget: {
        dailyRequestLimit: budgetCfg.dailyRequestLimit,
        commentaryDailyLimit: budgetCfg.commentaryDailyLimit,
        summaryDailyLimit: budgetCfg.summaryDailyLimit,
        askDailyLimit: budgetCfg.askDailyLimit,
        moderationReserve: budgetCfg.moderationReserve,
        highPriorityReserve: budgetCfg.highPriorityReserve,
      },
      secondary: secondaryStatus,
    };
  }

  /**
   * Returns true if either primary or secondary provider has credentials and model configured.
   */
  hasConfiguredProvider() {
    return (
      isProviderConfigured(this.getConfig()) ||
      isProviderConfigured(this.getSecondaryConfig())
    );
  }

  /**
   * Checks whether a low-priority commentary call would currently be allowed
   * on either the primary or configured secondary provider without sending HTTP.
   */
  canRunFeature(feature = "commentary", priority = "low") {
    const budgetCfg = this.getBudgetConfig();
    const nowMs = this.now();
    const candidates = [
      { cfg: this.getConfig(), state: this.primaryState },
      { cfg: this.getSecondaryConfig(), state: this.secondaryState },
    ];

    for (const { cfg, state } of candidates) {
      if (!isProviderConfigured(cfg)) continue;
      if (nowMs < state.cooldownUntilMs || nowMs < state.outageUntilMs) continue;
      if (
        priority === "low" &&
        this._isProviderLowQuota(state, {
          minRequests: budgetCfg.lowQuotaMinRequests,
          minTokens: budgetCfg.minLowPriorityTokens,
          freshnessMs: budgetCfg.freshnessMs,
        })
      ) {
        continue;
      }
      const budgetCheck = this._evaluateBudget(state, { feature, priority }, budgetCfg);
      if (budgetCheck.allowed) {
        return { allowed: true, provider: cfg.provider || "groq" };
      }
    }

    return { allowed: false, provider: null };
  }

  resetRuntimeState() {
    const nowMs = this.now();
    this.primaryState = createProviderState(nowMs);
    this.secondaryState = createProviderState(nowMs);
  }

  /**
   * Acquires a concurrency slot using priority ordering:
   * high (moderation / ask) > normal (innings summary) > low (commentary).
   */
  _acquire(maxConcurrency, priority = "normal") {
    if (this.inFlight < maxConcurrency) {
      this.inFlight += 1;
      return Promise.resolve();
    }

    if (this.queue.length >= this.maxQueue) {
      return Promise.reject(
        new GroqClientError(
          "AI_QUEUE_FULL",
          "AI request queue is temporarily full.",
          { retryable: true }
        )
      );
    }

    const rank = priority === "high" ? 0 : priority === "low" ? 2 : 1;
    return new Promise((resolve) => {
      const entry = { resolve, rank };
      const insertIdx = this.queue.findIndex((item) => item.rank > rank);
      if (insertIdx === -1) {
        this.queue.push(entry);
      } else {
        this.queue.splice(insertIdx, 0, entry);
      }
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
   * Lists models available to the configured Groq account (never exposes API key).
   */
  async listModels() {
    const cfg = this.getConfig();
    if (!cfg.apiKey) {
      throw new GroqClientError(
        "GROQ_NOT_CONFIGURED",
        "GROQ_API_KEY must be configured in backend/.env.",
        { retryable: false }
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
    try {
      const response = await this.fetchImpl(`${cfg.baseUrl}/models`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new GroqClientError(
          `GROQ_HTTP_${response.status}`,
          `Groq models endpoint returned HTTP ${response.status}.`,
          { status: response.status, retryable: false }
        );
      }

      const data = await response.json();
      return Array.isArray(data?.data) ? data.data.map((m) => m.id).filter(Boolean) : [];
    } finally {
      clearTimeout(timer);
    }
  }

  async _executeProviderRequest({
    cfg,
    state,
    providerLabel,
    messages,
    temperature,
    maxTokens,
    jsonMode,
    priority,
    feature,
    timeoutMs,
    maxRetries,
    budgetCfg,
  }) {
    let lastError = null;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = this.now();
      let nextDelayMs = null;

      try {
        const body = {
          model: cfg.model,
          messages,
          temperature,
          max_tokens: maxTokens,
        };
        if (jsonMode && cfg.supportsJsonMode !== false) {
          body.response_format = { type: "json_object" };
        }

        // Count every outbound HTTP attempt toward the daily request budget
        this._recordUsage(state, feature);

        const response = await this.fetchImpl(`${cfg.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        const nowMs = this.now();
        const rateLimit = extractRateLimitHeaders(response.headers, nowMs);
        if (rateLimit) {
          state.lastRateLimit = rateLimit;
          state.rateLimitCapturedAtMs = nowMs;
          const resetMs = parseResetDurationMs(
            rateLimit.resetRequests,
            budgetCfg.maxCooldownMs
          );
          if (resetMs !== null) {
            state.rateLimitResetAtMs = nowMs + resetMs;
          } else {
            state.rateLimitResetAtMs = nowMs + budgetCfg.freshnessMs;
          }
        }

        if (!response.ok) {
          const retryable = response.status === 429 || response.status >= 500;
          const retryAfterHeader = response.headers?.get?.("retry-after");
          const shortRetryMs =
            response.status === 429
              ? parseRetryAfterMs(retryAfterHeader, Math.max(timeoutMs, 10_000))
              : null;

          // Compute real provider cooldown separately so daily RPD resets aren't capped at 10s
          let cooldownMs = null;
          if (response.status === 429) {
            const fullRetryAfterMs = parseResetDurationMs(
              retryAfterHeader,
              budgetCfg.maxCooldownMs
            );
            const resetReqMs = parseResetDurationMs(
              rateLimit?.resetRequests,
              budgetCfg.maxCooldownMs
            );
            const remReq = parseOptionalNumber(rateLimit?.remainingRequests);

            if (fullRetryAfterMs !== null) {
              cooldownMs = fullRetryAfterMs;
            } else if (!Number.isNaN(remReq) && remReq <= 0 && resetReqMs !== null) {
              cooldownMs = resetReqMs;
            } else if (!Number.isNaN(remReq) && remReq <= 0) {
              cooldownMs = budgetCfg.defaultDailyCooldownMs;
            } else {
              cooldownMs = resetReqMs ?? shortRetryMs ?? 2000;
            }

            state.cooldownUntilMs = Math.max(state.cooldownUntilMs, nowMs + cooldownMs);
          }

          // Do not burn retries in a loop when provider signals long cooldown (> 10s)
          const longCooldown = cooldownMs !== null && cooldownMs > 10_000;
          nextDelayMs = shortRetryMs;

          const err = new GroqClientError(
            providerLabel === "groq"
              ? `GROQ_HTTP_${response.status}`
              : `${providerLabel.toUpperCase()}_HTTP_${response.status}`,
            `${providerLabel} API returned HTTP ${response.status}.`,
            {
              status: response.status,
              retryable: retryable && !longCooldown,
              retryAfterMs: cooldownMs ?? shortRetryMs,
              provider: providerLabel,
            }
          );

          this._recordFailure(state, err, budgetCfg);

          if (!err.retryable || attempt === maxRetries) {
            throw err;
          }
          lastError = err;
        } else {
          const data = await response.json();
          const content = data?.choices?.[0]?.message?.content;
          if (typeof content !== "string" || !content.trim()) {
            const emptyErr = new GroqClientError(
              "GROQ_EMPTY_RESPONSE",
              `${providerLabel} API returned an empty completion.`,
              { retryable: false, provider: providerLabel }
            );
            throw emptyErr;
          }

          this._recordSuccess(state);

          // If a successful response still shows zero remaining requests, arm cooldown cleanly
          const remReq = parseOptionalNumber(rateLimit?.remainingRequests);
          if (!Number.isNaN(remReq) && remReq <= 0 && state.rateLimitResetAtMs > nowMs) {
            state.cooldownUntilMs = Math.max(
              state.cooldownUntilMs,
              state.rateLimitResetAtMs
            );
          }

          return {
            content: content.trim(),
            model: data?.model || cfg.model,
            provider: providerLabel,
            latencyMs: this.now() - startedAt,
            usage: data?.usage || null,
            rateLimit,
          };
        }
      } catch (err) {
        if (err instanceof GroqClientError) {
          lastError = err;
          if (!err.retryable || attempt === maxRetries) {
            throw err;
          }
        } else if (err?.name === "AbortError") {
          lastError = new GroqClientError(
            "GROQ_TIMEOUT",
            `${providerLabel} API request timed out after ${timeoutMs}ms.`,
            { retryable: true, provider: providerLabel }
          );
          this._recordFailure(state, lastError, budgetCfg);
          if (attempt === maxRetries) {
            throw lastError;
          }
        } else {
          lastError = new GroqClientError(
            "GROQ_NETWORK_ERROR",
            err?.message || `${providerLabel} API network error.`,
            { retryable: true, provider: providerLabel }
          );
          this._recordFailure(state, lastError, budgetCfg);
          if (attempt === maxRetries) {
            throw lastError;
          }
        }
      } finally {
        clearTimeout(timer);
      }

      // Honor short server Retry-After header when present; otherwise bounded exponential backoff
      const delayMs =
        nextDelayMs !== null
          ? nextDelayMs
          : Math.min(2000, 200 * Math.pow(2, attempt));
      await new Promise((r) => setTimeout(r, delayMs));
    }

    throw lastError || new GroqClientError("GROQ_FAILED", `${providerLabel} API request failed.`);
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
    const primaryCfg = this.getConfig();
    const secondaryCfg = this.getSecondaryConfig();
    const budgetCfg = this.getBudgetConfig();
    const effectiveFeature = inferFeature(priority, feature);

    const primaryConfigured = isProviderConfigured(primaryCfg);
    const secondaryConfigured = isProviderConfigured(secondaryCfg);

    if (!primaryConfigured && !secondaryConfigured) {
      throw new GroqClientError(
        "GROQ_NOT_CONFIGURED",
        "GROQ_API_KEY and GROQ_MODEL must be configured in backend/.env.",
        { retryable: false }
      );
    }

    const candidates = [];
    if (primaryConfigured) {
      candidates.push({
        cfg: primaryCfg,
        state: this.primaryState,
        providerLabel: primaryCfg.provider || "groq",
        isSecondary: false,
      });
    }
    if (secondaryConfigured) {
      candidates.push({
        cfg: secondaryCfg,
        state: this.secondaryState,
        providerLabel: secondaryCfg.provider || "secondary",
        isSecondary: true,
      });
    }

    const maxConcurrency = Math.max(1, primaryCfg?.maxConcurrency || 3);
    await this._acquire(maxConcurrency, priority);

    try {
      let lastError = null;
      const nowMs = this.now();

      for (const candidate of candidates) {
        const { cfg, state, providerLabel, isSecondary } = candidate;

        // Skip provider while in rate-limit cooldown or outage circuit breaker
        if (nowMs < state.cooldownUntilMs) {
          if (priority === "low") {
            this._rollDailyUsageIfNeeded(state).deferred += 1;
            lastError = new GroqClientError(
              "AI_QUOTA_DEFERRED",
              `Low-priority AI request deferred while ${providerLabel} is in rate-limit cooldown.`,
              { retryable: false, provider: providerLabel }
            );
          } else {
            lastError = new GroqClientError(
              "GROQ_HTTP_429",
              `${providerLabel} API is in rate-limit cooldown.`,
              {
                status: 429,
                retryable: false,
                retryAfterMs: state.cooldownUntilMs - nowMs,
                provider: providerLabel,
              }
            );
          }
          continue;
        }

        if (nowMs < state.outageUntilMs) {
          lastError = new GroqClientError(
            "AI_CIRCUIT_OPEN",
            `${providerLabel} API circuit breaker is open after repeated outages.`,
            {
              retryable: false,
              retryAfterMs: state.outageUntilMs - nowMs,
              provider: providerLabel,
            }
          );
          continue;
        }

        // Check low-quota header guard for low-priority commentary
        if (
          priority === "low" &&
          this._isProviderLowQuota(state, {
            minRequests: budgetCfg.lowQuotaMinRequests,
            minTokens: 250,
            freshnessMs: budgetCfg.freshnessMs,
          })
        ) {
          this._rollDailyUsageIfNeeded(state).deferred += 1;
          lastError = new GroqClientError(
            "AI_QUOTA_DEFERRED",
            "Low-priority AI request deferred to reserve quota for moderation and Ask the Match.",
            { retryable: false, provider: providerLabel }
          );
          continue;
        }

        // Check UTC-day budget & priority reservation
        const budgetCheck = this._evaluateBudget(
          state,
          { feature: effectiveFeature, priority },
          budgetCfg
        );
        if (!budgetCheck.allowed) {
          this._rollDailyUsageIfNeeded(state).deferred += 1;
          lastError = new GroqClientError(budgetCheck.code, budgetCheck.reason, {
            retryable: false,
            provider: providerLabel,
          });
          continue;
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

        try {
          const result = await this._executeProviderRequest({
            cfg,
            state,
            providerLabel,
            messages,
            temperature,
            maxTokens,
            jsonMode,
            priority,
            feature: effectiveFeature,
            timeoutMs: effectiveTimeoutMs,
            maxRetries: effectiveMaxRetries,
            budgetCfg,
          });

          if (isSecondary && primaryConfigured) {
            this._rollDailyUsageIfNeeded(state).failovers += 1;
            return { ...result, failoverFrom: primaryCfg.provider || "groq" };
          }
          return result;
        } catch (err) {
          lastError = err;
          // Non-retryable auth/bad-request errors should still allow failover to secondary
          const canFailover =
            candidates.length > 1 &&
            !isSecondary &&
            (err.status === 429 ||
              err.status === 401 ||
              err.status === 403 ||
              err.status >= 500 ||
              err.code === "GROQ_TIMEOUT" ||
              err.code === "GROQ_NETWORK_ERROR" ||
              err.code === "GROQ_EMPTY_RESPONSE");

          if (!canFailover) {
            throw err;
          }
        }
      }

      throw (
        lastError ||
        new GroqClientError("GROQ_FAILED", "All configured AI providers are unavailable.")
      );
    } finally {
      this._release(maxConcurrency);
    }
  }
}

const defaultGroqClient = new GroqClient();
let activeGroqClient = defaultGroqClient;

export function getGroqClient() {
  return activeGroqClient;
}

export function setGroqClient(client) {
  activeGroqClient = client;
}

export function resetGroqClient() {
  activeGroqClient = defaultGroqClient;
}

export function isGroqClientOverridden() {
  return activeGroqClient !== defaultGroqClient;
}

export default defaultGroqClient;
