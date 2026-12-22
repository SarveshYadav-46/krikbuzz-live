import { getAiProviderOrder } from "../config/aiConfig.js";
import {
  getGeminiClient,
  isGeminiClientOverridden,
} from "./geminiClient.js";
import {
  GroqClientError,
  getGroqClient,
  isGroqClientOverridden,
} from "./groqClient.js";

function getClientConfigured(client) {
  if (!client) return false;
  if (typeof client.hasConfiguredProvider === "function") {
    return client.hasConfiguredProvider();
  }
  // Plain mock objects injected in unit tests are treated as configured
  return typeof client.chatCompletion === "function";
}

function isFailoverEligibleError(err) {
  if (!err) return false;
  const code = String(err.code || "");
  const status = Number(err.status);

  if (
    code === "AI_QUOTA_DEFERRED" ||
    code === "AI_DAILY_BUDGET_EXHAUSTED" ||
    code === "AI_CIRCUIT_OPEN" ||
    code === "AI_QUEUE_FULL" ||
    code === "GEMINI_NOT_CONFIGURED" ||
    code === "GROQ_NOT_CONFIGURED" ||
    code === "GEMINI_TIMEOUT" ||
    code === "GROQ_TIMEOUT" ||
    code === "GEMINI_NETWORK_ERROR" ||
    code === "GROQ_NETWORK_ERROR" ||
    code === "GEMINI_EMPTY_RESPONSE" ||
    code === "GROQ_EMPTY_RESPONSE"
  ) {
    return true;
  }

  if (
    status === 429 ||
    status === 401 ||
    status === 403 ||
    (Number.isInteger(status) && status >= 500)
  ) {
    return true;
  }

  return false;
}

function createProviderStats() {
  return {
    requests: 0,
    successes: 0,
    failures: 0,
    failoversFrom: 0,
    failoversTo: 0,
    lastLatencyMs: null,
    lastErrorCode: null,
    lastSuccessAt: null,
    lastFailureAt: null,
  };
}

/**
 * Reusable multi-provider AI manager supporting configurable primary -> secondary
 * routing (default: Gemini primary, Groq secondary), automatic failover on
 * rate limits/timeouts/outages/budget exhaustion, and per-provider health tracking.
 */
export class AiProviderManager {
  constructor({
    getProviderOrder = getAiProviderOrder,
    providers = null,
    now = () => Date.now(),
  } = {}) {
    this.getProviderOrder = getProviderOrder;
    this.customProviders = providers;
    this.now = now;
    this.stats = new Map();
    this.totalFailovers = 0;
  }

  _getProviderMap() {
    if (this.customProviders) {
      return this.customProviders;
    }
    return {
      gemini: getGeminiClient(),
      groq: getGroqClient(),
    };
  }

  _ensureStats(name) {
    if (!this.stats.has(name)) {
      this.stats.set(name, createProviderStats());
    }
    return this.stats.get(name);
  }

  _resolveOrderedProviders() {
    // Preserve full compatibility with existing unit tests that inject setGroqClient(mock)
    if (
      !this.customProviders &&
      isGroqClientOverridden() &&
      !isGeminiClientOverridden()
    ) {
      return [{ name: "groq", client: getGroqClient() }];
    }

    const providerMap = this._getProviderMap();
    const order = this.getProviderOrder();
    const resolved = [];
    for (const name of order) {
      if (providerMap[name]) {
        resolved.push({ name, client: providerMap[name] });
      }
    }
    // Append any custom providers not explicitly listed
    for (const [name, client] of Object.entries(providerMap)) {
      if (client && !resolved.some((entry) => entry.name === name)) {
        resolved.push({ name, client });
      }
    }
    return resolved;
  }

  hasConfiguredProvider() {
    return this._resolveOrderedProviders().some(({ client }) =>
      getClientConfigured(client)
    );
  }

  canRunFeature(feature = "commentary", priority = "low") {
    const ordered = this._resolveOrderedProviders();
    for (const { name, client } of ordered) {
      if (!getClientConfigured(client)) continue;
      if (typeof client.canRunFeature === "function") {
        const check = client.canRunFeature(feature, priority);
        if (check?.allowed) {
          return { allowed: true, provider: check.provider || name };
        }
        continue;
      }
      return { allowed: true, provider: name };
    }
    return { allowed: false, provider: null };
  }

  async chatCompletion(options = {}) {
    const ordered = this._resolveOrderedProviders();
    const configured = ordered.filter(({ client }) => getClientConfigured(client));

    if (configured.length === 0) {
      throw new GroqClientError(
        "AI_NOT_CONFIGURED",
        "No AI provider is configured. Set GEMINI_API_KEY/GEMINI_MODEL or GROQ_API_KEY/GROQ_MODEL in backend/.env.",
        { retryable: false }
      );
    }

    let lastError = null;
    let firstFailedProvider = null;

    for (let i = 0; i < configured.length; i += 1) {
      const { name, client } = configured[i];
      const st = this._ensureStats(name);
      st.requests += 1;
      const startedAt = this.now();

      try {
        const result = await client.chatCompletion(options);
        const latencyMs = result?.latencyMs ?? this.now() - startedAt;
        st.successes += 1;
        st.lastLatencyMs = latencyMs;
        st.lastSuccessAt = new Date(this.now()).toISOString();

        const effectiveProvider = result?.provider || name;
        if (firstFailedProvider) {
          st.failoversTo += 1;
          this.totalFailovers += 1;
          return {
            ...result,
            provider: effectiveProvider,
            latencyMs,
            failoverFrom: result?.failoverFrom || firstFailedProvider,
          };
        }

        return {
          ...result,
          provider: effectiveProvider,
          latencyMs,
        };
      } catch (err) {
        st.failures += 1;
        st.lastErrorCode = err?.code || "UNKNOWN";
        st.lastFailureAt = new Date(this.now()).toISOString();
        lastError = err;

        const hasNext = i < configured.length - 1;
        if (hasNext && isFailoverEligibleError(err)) {
          st.failoversFrom += 1;
          if (!firstFailedProvider) {
            firstFailedProvider = name;
          }
          continue;
        }
        throw err;
      }
    }

    throw (
      lastError ||
      new GroqClientError(
        "AI_ALL_PROVIDERS_UNAVAILABLE",
        "All configured AI providers are temporarily unavailable."
      )
    );
  }

  getQuotaStatus() {
    const ordered = this._resolveOrderedProviders();
    const providers = {};

    for (const { name, client } of ordered) {
      const quota =
        typeof client?.getQuotaStatus === "function" ? client.getQuotaStatus() : null;
      const runtime = this._ensureStats(name);
      const configured = getClientConfigured(client);

      let health = quota?.status || null;
      if (!health) {
        if (!configured) health = "unconfigured";
        else if (quota?.outageActive) health = "outage";
        else if (quota?.cooldownActive) health = "cooldown";
        else if (quota?.dailyUsage && quota.dailyUsage.remaining <= 0) health = "exhausted";
        else health = "healthy";
      }

      providers[name] = {
        name,
        configured,
        health,
        quota,
        stats: { ...runtime },
      };
    }

    const order = ordered.map((e) => e.name);
    const primaryName = order[0] || null;
    const primaryQuota = primaryName ? providers[primaryName]?.quota : null;

    return {
      providerOrder: order,
      primaryProvider: primaryName,
      totalFailovers: this.totalFailovers,
      // Keep top-level summary compatible with existing /api/health/details readers
      budget: primaryQuota?.budget || null,
      dailyUsage: primaryQuota?.dailyUsage || null,
      cooldownActive: Boolean(primaryQuota?.cooldownActive),
      outageActive: Boolean(primaryQuota?.outageActive),
      lowQuota: Boolean(primaryQuota?.lowQuota),
      secondary: providers[order[1]]?.quota || primaryQuota?.secondary || null,
      providers,
    };
  }

  resetRuntimeState() {
    this.stats.clear();
    this.totalFailovers = 0;
  }
}

const defaultAiProviderManager = new AiProviderManager();
let activeAiProviderManager = defaultAiProviderManager;

export function getAiProviderManager() {
  return activeAiProviderManager;
}

export function setAiProviderManager(manager) {
  activeAiProviderManager = manager;
}

export function resetAiProviderManager() {
  activeAiProviderManager = defaultAiProviderManager;
}

export default defaultAiProviderManager;
