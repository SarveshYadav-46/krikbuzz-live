# AI Usage Log — Krikbuzz Live

This document honestly records the actual AI tools, providers, runtime integrations, grounding safeguards, and human verification used in **Krikbuzz Live**. No token counts, costs, or fabricated call histories are invented.

---

## 1. Development Assistance AI Tools

| Tool / Provider | Purpose | Actual Scope |
|---|---|---|
| **Antigravity (Google DeepMind — Gemini model)** | Final submission audit, verification & documentation | Repository inspection, secret scan, backend test & frontend build execution, live 50-client WebSocket benchmark, documentation updates (`README.md`, `ARCHITECTURE.md`, `AI_USAGE_LOG.md`), and verification report. |
| **AI Coding Assistance (during initial build, Dec 22–24, 2026)** | Development, debugging & refactoring support | *Exact prompt logs, token totals, and historical session costs were not recorded in the repository and are not fabricated here.* |

> **Transparency Note:** Personal IDE chat histories and billing statements are outside this repository. Exact cumulative development token usage and costs are **not tracked** in Git and are intentionally omitted rather than estimated.

---

## 2. Runtime AI Providers & Configuration

The backend uses an `AiProviderManager` (`backend/src/services/aiProviderManager.js`) supporting ordered failover (`AI_PROVIDER_ORDER=gemini,groq`):

| Provider | SDK / Integration | Configured Model | Production Status (verified 2026-12-24 via `/api/health/details`) |
|---|---|---|---|
| **Google Gemini** | `@google/genai` (`geminiClient.js`) | Placeholder (`GEMINI_MODEL` not set) | **Unconfigured** (`configured: false`, `health: "unconfigured"`) on both Render production and local `GEMINI_MODEL`. |
| **Groq API** | OpenAI-compatible HTTP (`groqClient.js`, `https://api.groq.com/openai/v1`) | `qwen/qwen3.8-27b` | **Active & Healthy** (`configured: true`, `health: "healthy"`, `3/3` requests succeeded during sampled uptime, `lastLatencyMs: 339ms`). |
| **Custom Secondary OpenAI-Compatible Provider** | Optional env-driven adapter | None configured | **Unconfigured** (`configured: false`). |

---

## 3. Runtime AI Features & Purpose

### 3.1 Ball-by-Ball AI Commentary (`commentaryService.js`)
- **Purpose:** Generate concise, factual commentary for simulated deliveries without blocking the 3-second simulator loop.
- **Prompt & Grounding:** Supplies structured delivery facts (`batter`, `over.ball`, `runs`, `extraType`, `isWicket`, `scoreboard` snapshot) and forbids inventing shots, speeds, dismissals, fielding positions, or milestones.
- **Hallucination Prevention:** Post-generation regex & numeric allow-list validator (`FORBIDDEN_HALLUCINATION_PATTERNS`) rejects unverified shots (`cover drive`, `yorker`, etc.), speeds (`km/h`, `mph`), dismissal types (`lbw`, `bowled`, `run out`), fielding positions, milestones (`duck`, `fifty`, `century`), lead/trail phrases, ambiguous wicket phrases implying zero innings runs (`without scoring`, `for zero`, `scoreless`), uninvolved players, wrong `first ball` references, and unverified numbers.
- **Fallback Mechanism:** Invalid, failed, deferred, or throttled deliveries emit either a validated reusable template (`commentarySource: "reused"`) or a deterministic factual template (`commentarySource: "fallback"`). The UI explicitly labels `AI Commentary` vs `Reused` vs `Fallback`.

### 3.2 Grounded Match Q&A — Ask the Match (`askService.js`)
- **Purpose:** Answer natural-language fan questions about the live simulated match.
- **Prompt & Grounding:** The LLM is **only** permitted to classify the question into a strict intent whitelist (`current_score`, `top_scorer`, `player_stats`, `runs_and_wickets`, `run_rate`, `overs_completed`, `boundaries`, `recent_deliveries`, `target_and_rrr`, `unsupported`). All numerical answers are computed deterministically from MongoDB `Match` and `Ball` records.
- **Prompt Injection Defense:** Regex pre-filter rejects injection/off-topic requests (`ignore instructions`, `system prompt`, `reveal key`, `who will win`, `weather`, etc.) before calling any provider.
- **Fallback Mechanism:** Deterministic keyword classifier (`classifyIntentFallback`) handles intent mapping whenever AI providers are unavailable or unconfigured.

### 3.3 AI Innings Summary (`inningsSummaryService.js`)
- **Purpose:** Generate exactly **3 factual highlights** once per completed `inningsId` (enforced by unique index `{ matchId, inningsId }`).
- **Grounding:** Backend computes exact totals (`totalRuns`, `wickets`, `overs`, `runRate`, `fours`, `sixes`, `extrasRuns`, `wides`, `noBalls`, `topScorer`) from persisted `Ball` documents and validates every number in the 3 returned highlights (`validateSummaryHighlights`).
- **Fallback Mechanism:** Deterministic 3-line summary (`buildFallbackHighlights`) explicitly tagged `summarySource: "fallback"`.

### 3.4 Contextual Fan Chat Moderation (`moderationService.js`)
- **Purpose:** Prevent harassment, hate speech, threats, profanity, and obfuscated abuse in live fan chat.
- **Two-Layer Pipeline:**
  1. **Layer 1 (Deterministic):** Instant rule-based filter catching profanity, threats, and leetspeak/separator obfuscation at zero AI cost.
  2. **Layer 2 (AI Contextual):** Calls active provider with `temperature: 0`, `jsonMode: true`, `priority: "high"`. Wraps user text as JSON untrusted data (`{"untrustedMessage": "..."}`) and enforces strict `{"decision":"allow"|"block","reason":"..."}` schema validation.
- **Fail-Closed Guarantee:** On unconfigured AI, quota exhaustion, provider failure, or malformed JSON, moderation throws `ModerationUnavailableError` (**HTTP 503**) rather than publishing unmoderated chat.

---

## 4. Rate Limits, Quota Budgets & Cost Considerations

Default per-provider daily budget (`backend/src/config/aiConfig.js`), tuned for Groq's observed `100 requests/day` and `8,000 tokens` rate-limit headers:

| Feature / Bucket | Priority | Default Daily Limit | Rationale |
|---|---|---|---|
| Moderation | `high` | `55` reserved | Prevents unmoderated chat outage; Layer 1 handles obvious abuse locally. |
| Ask the Match | `high` | `20` | Plus `10 req/60s` sliding-window endpoint rate limit. |
| Innings Summary | `normal` | `10` | One summary persisted per unique `inningsId`. |
| Commentary | `low` | `15` | Batched (`6` balls / `16.5s` window) + `minIntervalMs` (`96 min` default) + template reuse to prevent exhausting daily quota on 3s ticks. |
| **Total Daily Cap** | — | **`100`** | Verified against live Groq headers (`limitRequests: "100"`, `remainingRequests: "87"` on 2026-12-24). |

- **Actual observed production usage snapshot (2026-12-24T17:14:57Z, current Render uptime `745s`):**
  - Groq: `3` total calls (`summary: 2`, `commentary: 1`, `ask: 0`, `moderation: 0`, `failures: 0`).
  - Commentary queue: `aiBatches: 1`, `aiLines: 6`, `reusedLines: 76`, `fallbackLines: 162`, `skippedForThrottle: 238`.
- **Cost:** Deployed using free-tier/low-quota API tiers. Actual billing invoices and historical cumulative costs are not stored in this repo and are not estimated.

---

## 5. Human Verification & Automated Testing

- All AI safety, grounding, failover, quota, moderation, and Q&A behaviors are covered by automated Node.js test suites (`backend/src/tests/`):
  - `ai.test.js` — Commentary grounding/validator, async queue, out-of-order updates, Ask the Match MongoDB computation, prompt-injection defense, fail-safe `503` moderation, attempt throttling.
  - `multiProvider.test.js` — Gemini payload mapping, `@google/genai` SDK contract, key redaction, Gemini -> Groq failover and recovery.
  - `part7.test.js` — Blocking lead/margin/duck/first-ball hallucinations, priority queue ordering, 3-highlight innings summaries, low-quota commentary deferral.
  - `quotaStrategy.test.js` — Header parsing, daily budgets, 429 cooldowns, circuit breaker, template reuse, `/api/health/details` redaction.
- **Latest verified run (2026-12-25):** `95 / 95` tests passed across `18` suites (`0` failed), including ambiguous wicket-commentary rejection and bowling T20 rule regression tests.
- Manual human inspection is still recommended for live end-to-end verification of `GEMINI_API_KEY` + `GEMINI_MODEL` if Gemini primary routing is desired in production.
