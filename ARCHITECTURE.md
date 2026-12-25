# Krikbuzz Live — System Architecture

> **Disclaimer:** All matches in Krikbuzz Live are **continuously simulated T20 demo matches** (`matchId: "demo"`, India vs Australia) persisted in MongoDB Atlas. No real-world external cricket data feeds are connected.

---

## 1. System Architecture

```mermaid
flowchart TB
  subgraph Client["Frontend — React 19 + Vite 8 + Tailwind v4 PWA (Vercel)"]
    Pages["Pages: Home, LiveMatch, Login, Register, AdminDashboard"]
    Contexts["AuthContext (JWT Bearer) + ThemeContext (Day/Night)"]
    Hooks["useWebSocket, useMatch, usePredictions, useChat, useAskMatch, useWicketAlerts"]
    Offline["localStorage Public Scorecard Cache + Service Worker (sw.js)"]
  end

  subgraph Backend["Backend — Node.js 20+ / Express 5 / ws (Render)"]
    REST["REST API (/api/*)"]
    Middleware["CORS, Security Headers, authRateLimit, JWT Auth & RBAC"]
    Sim["Singleton CricketSimulator (3s tick + tx retry)"]
    WS["WebSocket Hub (/ws?matchId=...&since=...)"]
    Bus["Post-Commit EventBus (EventEmitter)"]
    Pred["Prediction & Leaderboard Service"]
    Chat["Fan Chat Service (5/10s accepted + 12/30s attempts)"]
    Mod["Hybrid Moderation Service (Rule-based + AI fail-closed)"]
    Comm["AI Commentary Service (Batched queue + Grounding validator)"]
    Ask["Ask the Match Service (Intent + MongoDB stat engine)"]
    Sum["Innings Summary Service (3 validated highlights / inningsId)"]
    AIMgr["AiProviderManager (Order: gemini -> groq, failover & daily budgets)"]
  end

  subgraph Data["Persistence — MongoDB Atlas"]
    DB[("KrikbuzzLiveDB (Replica Set, Multi-Doc Transactions)")]
  end

  subgraph AI["Configured AI Providers"]
    Gemini["Google Gemini (@google/genai) — Unconfigured in current prod env"]
    Groq["Groq OpenAI-Compatible API (qwen/qwen3.8-27b) — Active in prod"]
    Custom["Optional Secondary OpenAI-Compatible Provider — Unconfigured"]
  end

  Pages --> Contexts
  Pages --> Hooks
  Hooks --> Offline
  Hooks <-->|"HTTPS JSON"| REST
  Hooks <-->|"WSS JSON + Replay"| WS

  REST --> Middleware
  Middleware --> Pred
  Middleware --> Chat
  Middleware --> Ask
  Middleware --> Sim

  Sim -->|"ACID Tx (Ball + Match)"| DB
  Sim -->|"Post-Commit Events"| Bus

  Pred -->|"ACID Tx (Create / Lock / Score)"| DB
  Pred --> Bus

  Chat --> Mod
  Mod --> AIMgr
  Chat --> DB
  Chat --> Bus

  Ask --> DB
  Ask --> AIMgr

  Bus --> WS
  Bus --> Pred
  Bus --> Comm
  Bus --> Sum

  Comm --> DB
  Comm --> AIMgr
  Comm --> Bus

  Sum --> DB
  Sum --> AIMgr
  Sum --> Bus

  AIMgr --> Gemini
  AIMgr --> Groq
  AIMgr --> Custom
```

### Runtime Topology & Provider Reality

- **Frontend Hosting (Vercel):** Serves the static SPA bundle from `frontend/dist` with SPA fallback rewrites and `Cache-Control: no-cache, no-store, must-revalidate` on `/sw.js` (`frontend/vercel.json`).
- **Backend Hosting (Render):** Single always-on Node.js HTTP + WebSocket process (`https://krikbuzz-live-w07t.onrender.com`, `wss://krikbuzz-live-w07t.onrender.com/ws`) running exactly one `CricketSimulator` loop against MongoDB Atlas.
- **Database (MongoDB Atlas):** `KrikbuzzLiveDB` replica set supporting multi-document ACID transactions (`Ball` + `Match`, `Prediction` scoring + `Match.predictionRevision`).
- **AI Provider Routing (Verified 2026-12-24 on Render `/api/health/details`):**
  - Configured order: `AI_PROVIDER_ORDER=gemini,groq`.
  - **Primary (`gemini`):** `configured: false` in current production (and `GEMINI_MODEL` is empty in local `.env`).
  - **Secondary (`groq`):** `configured: true`, `health: "healthy"`, `limitRequests: 100/day`, `limitTokens: 8000` (active runtime provider in production).
  - **Optional custom secondary (`SECONDARY_AI_*`):** `configured: false`.

---

## 2. Data Model (Actual Mongoose Schemas)

All schemas live under `backend/src/models/`. Only collections, fields, and indexes present in those files are documented below.

### 2.1 `Match` (`matches` collection — `backend/src/models/Match.js`)

| Field | Type | Notes / Constraints |
|---|---|---|
| `matchId` | `String` | Required, **unique**, indexed, default `"demo"` |
| `teamA`, `teamB` | `String` | Required, defaults `"India"`, `"Australia"` |
| `teamAPlayers`, `teamBPlayers` | `[String]` | Required, default `[]` (11 players each seeded by engine) |
| `status` | `String` | Enum: `"live"`, `"innings_break"`, `"completed"` |
| `cycleNumber` | `Number` | Required, min `1`, default `1` (increments every full match cycle) |
| `innings` | `Number` | Required, enum: `[1, 2]`, default `1` |
| `inningsId` | `String` | Required, default `"cycle-1-inn-1"` (e.g. `"cycle-26-inn-2"`) |
| `battingTeam`, `bowlingTeam` | `String` | Required, defaults `"India"`, `"Australia"` |
| `totalRuns`, `wickets`, `legalBalls` | `Number` | Required, min `0`; `wickets` max `10` |
| `overs` | `String` | Required, default `"0.0"` |
| `runRate` | `Number` | Required, min `0`, default `0` |
| `striker`, `nonStriker` | `String` | Required |
| `currentBowler` | `String \| null` | Default `null` (active bowler; nullable for legacy docs) |
| `currentOverRuns`, `currentOverLegalBalls` | `Number` | Default `0` (exact maiden-over detection; prevents false maidens on mid-over legacy starts) |
| `nextBatterIndex` | `Number` | Required, min `2`, default `2` |
| `lastSeq` | `Number` | Required, min `0`, default `0` (monotonic optimistic concurrency guard) |
| `predictionRevision` | `Number` | Required, min `0`, default `0` |
| `target` | `Number \| null` | Default `null` (set in innings 2) |
| `firstInningsSummary` | `Subdoc \| null` | `{ inningsId, team, runs, wickets, legalBalls, overs }` (`_id: false`) |
| `firstInningsBattingStats` | `[Subdoc]` | Preserved Innings 1 batting stats for the Innings 1/2 scorecard selector (`_id: false`) |
| `firstInningsBowlingStats` | `[Subdoc]` | Preserved Innings 1 bowling stats for the Innings 1/2 scorecard selector (`_id: false`) |
| `battingStats` | `[Subdoc]` | `{ name, team, runs, balls, fours, sixes, strikeRate, isOut }` (`_id: false`) |
| `bowlingStats` | `[Subdoc]` | `{ name, team, legalBalls, overs, maidens, runsConceded, wickets, economy, wides, noBalls, dots }` (`_id: false`, `legalBalls` max `24`) |
| `createdAt`, `updatedAt` | `Date` | Mongoose `timestamps: true` |

**Indexes:** Unique index on `{ matchId: 1 }`.

### 2.2 `Ball` (`balls` collection — `backend/src/models/Ball.js`)

| Field | Type | Notes / Constraints |
|---|---|---|
| `matchId` | `String` | Required, links logically to `Match.matchId` |
| `seq` | `Number` | Required, integer, min `1`, strictly monotonic per match |
| `cycleNumber` | `Number` | Required, min `1` |
| `innings` | `Number` | Required, enum: `[1, 2]` |
| `inningsId` | `String` | Required |
| `over` | `Number` | Required, min `0` (**0-indexed**: `0` = 1st over, `19` = 20th over) |
| `ball` | `Number` | Required, min `0`, max `6` |
| `batter` | `String` | Required |
| `bowler` | `String \| null` | Default `null` (active bowler; nullable for legacy docs) |
| `wicketType` | `String \| null` | Default `null` (supports `"run-out"` so run-outs are never credited to the bowler) |
| `runs`, `batterRuns` | `Number` | Required, min `0` |
| `extraType` | `String` | Enum: `"none"`, `"wide"`, `"no-ball"`, default `"none"` |
| `isWicket`, `isLegal` | `Boolean` | Required (`isWicket` default `false`) |
| `description` | `String` | Default `""` |
| `commentary` | `String \| null` | Default `null` (updated asynchronously post-commit) |
| `commentarySource` | `String \| null` | Enum: `"ai"`, `"reused"`, `"fallback"`, `null` |
| `commentaryProvider` | `String \| null` | Default `null` (e.g., `"groq"`, `"gemini"`) |
| `commentaryStatus` | `String` | Enum: `"pending"`, `"completed"`, `"failed"`, default `"pending"` |
| `commentaryUpdatedAt` | `Date \| null` | Default `null` |
| `scoreboard` | `Subdoc` | Snapshot: `{ totalRuns, wickets, legalBalls, overs, runRate, battingTeam, bowlingTeam, innings, inningsId, striker, nonStriker, currentBowler }` (`_id: false`) |
| `timestamp` | `Date` | Required, default `Date.now` |

**Indexes:**
- `{ matchId: 1, seq: 1 }` (**unique** — guarantees strictly unique sequence numbers per match)
- `{ matchId: 1, inningsId: 1, seq: 1 }` (replay queries)
- `{ matchId: 1, commentaryStatus: 1, seq: 1 }` (restart recovery of pending AI commentary)

### 2.3 `Prediction` (`predictions` collection — `backend/src/models/Prediction.js`)

| Field | Type | Notes / Constraints |
|---|---|---|
| `userId` | `String` | Required, indexed (stringified `User._id`) |
| `userName` | `String` | Required |
| `matchId` | `String` | Required |
| `inningsId` | `String` | Required |
| `innings` | `Number` | Required, enum: `[1, 2]` |
| `over` | `Number` | Required, integer, min `0`, max `19` (0-indexed) |
| `bucket` | `String` | Required, enum: `"0-5"`, `"6-10"`, `"11+"` |
| `actualRuns` | `Number \| null` | Default `null`, min `0` |
| `actualBucket` | `String \| null` | Enum: `"0-5"`, `"6-10"`, `"11+"`, `null` |
| `points` | `Number` | Default `0`, min `0` (`10` exact / `3` adjacent / `0` miss) |
| `status` | `String` | Enum: `"pending"`, `"scored"`, default `"pending"`, indexed |
| `isTestRecord` | `Boolean` | Default `false`, indexed (excluded from production leaderboard) |
| `createdAt` | `Date` | Required, default `Date.now` |
| `scoredAt` | `Date \| null` | Default `null` |

**Indexes:**
- `{ userId: 1, matchId: 1, inningsId: 1, over: 1 }` (**unique** — prevents duplicate predictions per user per over per innings)
- `{ matchId: 1, inningsId: 1, over: 1, status: 1 }` (scoring lookups)
- `{ matchId: 1, status: 1, userId: 1 }` (leaderboard aggregation)

### 2.4 `ChatMessage` (`chatmessages` collection — `backend/src/models/ChatMessage.js`)

| Field | Type | Notes / Constraints |
|---|---|---|
| `matchId` | `String` | Required, indexed |
| `userId` | `String` | Required, indexed |
| `userName` | `String` | Required |
| `text` | `String` | Required, trimmed, minlength `1`, maxlength `300` |
| `moderationStatus` | `String` | Enum: `"accepted"`, `"rejected"`, default `"accepted"`, indexed |
| `moderationReason` | `String \| null` | Default `null` |
| `isTestRecord` | `Boolean` | Default `false`, indexed |
| `createdAt` | `Date` | Required, default `Date.now` |

**Indexes:**
- `{ matchId: 1, moderationStatus: 1, createdAt: -1, _id: -1 }` (paginated accepted-only public chat history)
- `{ userId: 1, matchId: 1, moderationStatus: 1, createdAt: -1 }` (per-user audit / rate queries)

### 2.5 `InningsSummary` (`inningssummaries` collection — `backend/src/models/InningsSummary.js`)

| Field | Type | Notes / Constraints |
|---|---|---|
| `matchId` | `String` | Required |
| `inningsId` | `String` | Required |
| `cycleNumber` | `Number` | Required, min `1` |
| `innings` | `Number` | Required, enum: `[1, 2]` |
| `battingTeam`, `bowlingTeam` | `String` | Required |
| `highlights` | `[String]` | Required, validator enforces **exactly 3** items |
| `summarySource` | `String` | Required, enum: `"ai"`, `"fallback"` |
| `summaryProvider` | `String \| null` | Default `null` |
| `stats` | `Subdoc` | `{ totalRuns, wickets, legalBalls, overs, runRate, fours, sixes, extrasRuns, wides, noBalls, topScorer: { name, runs, balls } }` (`_id: false`) |
| `createdAt` | `Date` | Required, default `Date.now` |

**Indexes:** Unique compound index on `{ matchId: 1, inningsId: 1 }`.

### 2.6 `User` (`users` collection — `backend/src/models/User.js`)

| Field | Type | Notes / Constraints |
|---|---|---|
| `name` | `String` | Required, trimmed, length `2..80` |
| `email` | `String` | Required, **unique**, trimmed, lowercase, max `160`, regex validated |
| `passwordHash` | `String` | Required, `select: false`, stripped from JSON/Object transforms |
| `role` | `String` | Enum: `"fan"`, `"admin"`, default `"fan"` |
| `isTestAccount` | `Boolean` | Default `false`, indexed |
| `createdAt`, `updatedAt` | `Date` | Mongoose `timestamps: true` |

**Indexes:** Unique index on `{ email: 1 }`; index on `{ isTestAccount: 1 }`.

### Entity Relationships

```mermaid
erDiagram
  MATCH ||--o{ BALL : "matchId"
  MATCH ||--o{ INNINGS_SUMMARY : "matchId + inningsId"
  MATCH ||--o{ PREDICTION : "matchId + inningsId"
  MATCH ||--o{ CHAT_MESSAGE : "matchId"
  USER ||--o{ PREDICTION : "userId"
  USER ||--o{ CHAT_MESSAGE : "userId"
```

---

## 3. Core Technical Flows

### 3.1 Ball Simulation & Atomic Persistence (`cricketSimulator.js`, `cricketEngine.js`)
1. On server startup (`SIMULATOR_ENABLED !== "false"`), `CricketSimulator.ensureMatchExists()` recovers existing persisted `demo` match state without resetting progress.
2. Every `SIMULATOR_INTERVAL_MS` (`3000ms` default), guarded by an in-process `isProcessing` flag, `generateAndPersistDelivery()` runs inside `runWithTransactionRetry()`:
   - Reads the `Match` document in a MongoDB session.
   - Picks a weighted delivery outcome (0/1/2/3/4/6 runs, wicket, wide, no-ball).
   - Computes next match state, batting stats, strike rotation, innings transition (at 20 overs or 10 wickets), and continuous cycle rollover (new `cycleNumber` + `inningsId`, while keeping `seq` strictly monotonic).
   - Strips immutable fields (`_id`, `__v`, `createdAt`, `updatedAt`, `predictionRevision`) and updates `Match` guarded by the expected `lastSeq`, and inserts the new `Ball` document with `seq = previousLastSeq + 1`.
3. Only **after** `session.commitTransaction()` succeeds does it emit post-commit events (`ball:created`, and when applicable `innings:changed` / `match:cycled`) on `eventBus`.

### 3.2 Transaction Retry & Concurrency Handling (`utils/mongoTransaction.js`)
- Wraps multi-document transactions with up to `5` transaction retries and `3` commit retries.
- **Transient retry (`TransientTransactionError`, `WriteConflict` code `112`, `NoSuchTransaction` code `251`):** Safely aborts the session, applies exponential backoff with jitter (`75ms` base → `600ms` cap), and re-executes the operation cleanly.
- **Unknown commit result (`UnknownTransactionCommitResult`, excluding `MaxTimeMSExpired` code `50`):** Retries `commitTransaction()` on the **same session** without duplicating writes.
- **Non-retryable errors (e.g., duplicate key `11000`):** Immediately abort and propagate without retrying or emitting events.
- Secondary abort/end errors are swallowed safely so the root error is preserved.

### 3.3 WebSocket Broadcasting (`websocket/wsServer.js`)
- Attached to the single Express HTTP server at `/ws?matchId=<id>&since=<seq>`.
- Validates `matchId` (`^[a-zA-Z0-9_-]{1,64}$`) and non-negative safe integer `since`; rejects invalid params or unknown matches with close code `1008`.
- Serializes each committed `ball` frame **once** per broadcast and fans it out to clients in that `matchId` room (room isolation).
- Ball frames are flattened JSON (`{ type: "ball", seq, matchId, ..., replay, emittedAt, match? }`).
- Non-ball room events (`commentary_update`, `innings_summary`, `prediction_window`, `prediction_result`, `leaderboard_update`, `chat`) never mutate `lastSentSeq`.
- Heartbeat pings every `30s` terminate stale connections; slow consumers exceeding `1 MB` `bufferedAmount` are terminated to protect healthy clients. Inbound JSON `{"type":"ping"}` receives `{"type":"pong","ts":...}`.

### 3.4 Reconnection & Zero-Gap Replay
1. On upgrade, the client is registered into the room **immediately** with `replaying: true` and an empty `replayBuffer` *before* any `await`.
2. After verifying the match exists, the server sends `{ type: "connected", matchId, since, timestamp }`.
3. Queries `Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 })` and streams missed deliveries with `replay: true`, yielding for TCP drain whenever `bufferedAmount > 512 KB` (`replayHighWaterMark`).
4. Synchronously (zero `await`s!) sorts `replayBuffer`, drains any live balls with `seq > lastSentSeq`, flips `replaying = false`, and emits `{ type: "replay_complete", matchId, replayedCount, lastSeq }`.
5. On the frontend, `useWebSocket` tracks `lastSeqRef` and `seenSeqsRef`, reconnects with exponential backoff (`1s → 15s` + jitter), and deduplicates overlapping deliveries.

### 3.5 Prediction Opening, Locking & Scoring (`predictionService.js`, `predictionScoring.js`)
- **Overs are 0-indexed** (`over: 0` = 1st over, `over: 19` = 20th over).
- **Eligibility:** Before ball 1 of the current over (0 deliveries including extras), that over is `OPEN`. Once ball 1 (legal, wide, or no-ball) is bowled, it `LOCKS` and the upcoming over (`currentOver + 1`) opens until its own first delivery. After ball 1 of over 19, no more overs remain in the innings.
- **Uniqueness:** Enforced by MongoDB unique index `{ userId, matchId, inningsId, over }`.
- **Scoring:** Runs on over completion (or early innings end using actual runs recorded so no prediction stays stuck pending). Total over runs include wides and no-balls:
  - `0-5`, `6-10`, `11+`
  - Exact bucket = **10 pts**; adjacent bucket = **3 pts**; non-adjacent = **0 pts**.
- Atomically transitions `status: "pending" → "scored"` and emits `prediction_window`, `prediction_result`, and `leaderboard_update`.

### 3.6 Leaderboard Updates
- Aggregates scored `Prediction` documents per match where `isTestRecord !== true`.
- Deterministic ranking (`rankLeaderboardRows`): `totalPoints DESC`, `correctPredictions DESC`, `totalPredictions ASC`, `userName ASC`, using standard competition ranking (`1, 1, 3`).
- Updated via `leaderboard_update` WebSocket events and `GET /api/matches/:id/leaderboard`.

### 3.7 Chat Moderation (`chatService.js`, `moderationService.js`, `rateLimitService.js`)
1. Requires authenticated `fan` or `admin` JWT; validates `1..300` char text.
2. **Attempt rate limit:** `12` attempts / `30s` per user (always commits on valid attempts to prevent AI quota abuse).
3. **Accepted rate limit:** `5` accepted messages / `10s` per user (atomic synchronous `reserveSlot()` with `release()` on rejection/error so rejected messages don't consume accepted quota).
4. **Layer 1 (deterministic):** Instant rule-based profanity, threat, and obfuscation (`@→a`, `1/!→i`, `0→o`, `$→s`, `3→e`, separator removal) check. Zero AI cost.
5. **Layer 2 (AI contextual):** Sends untrusted user text JSON-wrapped to `AiProviderManager` (`priority: "high"`, `feature: "moderation"`, `temperature: 0`, `jsonMode: true`). Strictly validates `{"decision":"allow"|"block","reason":"..."}`.
6. **Fail-closed safety:** If AI moderation is unconfigured, quota-exhausted, errors, or returns malformed JSON, throws `ModerationUnavailableError` (**HTTP 503**) rather than publishing unmoderated chat.
7. Abusive messages return **HTTP 422**; accepted messages persist with `moderationStatus: "accepted"` and broadcast `chat` to the match room.

### 3.8 AI Commentary Generation (`commentaryService.js`)
- Decoupled from the simulator commit path via an async queue (`MAX_QUEUE_SIZE = 50`, `MAX_WORKERS = 2`).
- **Mode:** `batched` (default: up to `6` deliveries per `16,500ms` window, tuned for 3-second simulator ticks).
- **Pacing & template reuse:** Honors `minIntervalMs` (default `floor(86400000 / 15) = 5,760,000ms` = 96 min) to stay within the 100 req/day provider cap. Throttled/deferred deliveries use previously validated outcome templates (`commentarySource: "reused"`) or deterministic factual templates (`commentarySource: "fallback"`).
- **Grounding validator:** Rejects invented shot names, bowling speeds, dismissal modes, fielding positions, milestones (`duck`, `fifty`, `century`), lead/trail phrases, uninvolved players, wrong `first ball` references, and unverified numbers.
- Persists commentary onto the original `Ball` document and emits `commentary_update` keyed to the original `seq`.

### 3.9 Grounded Match Q&A (`askService.js`)
- Public endpoint `POST /api/matches/:id/ask` with a `10` requests / `60s` sliding-window limiter.
- Rejects prompt-injection / off-topic patterns (`ignore instructions`, `system prompt`, `who will win`, `weather`, etc.) before calling any LLM.
- Uses AI strictly to classify intent into a fixed whitelist (`current_score`, `top_scorer`, `player_stats`, `runs_and_wickets`, `run_rate`, `overs_completed`, `boundaries`, `recent_deliveries`, `target_and_rrr`, `unsupported`), with a deterministic keyword classifier fallback (`classifyIntentFallback`).
- **All numerical answers are computed directly from MongoDB `Match` and `Ball` documents** — the LLM never writes statistical answers directly.

### 3.10 Authentication & Authorization (`authController.js`, `authMiddleware.js`, `authRateLimit.js`)
- HS256 JWT Bearer tokens signed with `JWT_SECRET` (`>= 32` chars enforced; no hardcoded fallback), containing minimal claims `{ sub, role }`. Default expiry `24h`.
- Passwords hashed with `bcryptjs` (default `12` rounds); login uses a pre-computed dummy hash comparison to prevent timing-based email enumeration.
- `POST /api/auth/signup` and `POST /api/auth/login` are IP rate-limited (`15` attempts / `60s`).
- Public signup **always** forces `role: "fan"`. Admins are provisioned solely via `npm run provision-admin` reading env vars.
- Every protected request verifies user existence and current `role` against MongoDB. `requireRole("fan")` guards predictions; `requireRole("admin")` guards `/simulate` and `/admin/status`; `requireRole("fan", "admin")` guards chat posting.

---

## 4. Engineering Trade-Offs

| Decision | Why Chosen | Advantages | Limitations |
|---|---|---|---|
| **MongoDB Atlas vs. Relational DB** | Flexible nested match snapshots (`battingStats`, `scoreboard`) and easy cloud replica-set transactions on Atlas free/shared tier. | Schema maps directly to live JSON payloads; compound unique indexes + ACID transactions cover ball/prediction atomicity. | Manual joins/logical references (`matchId`, `userId`); no SQL foreign-key enforcement. |
| **WebSockets vs. HTTP Polling** | Assignment requires <1s real-time delivery for 50 concurrent fans with replay. | Single persistent socket, ~11.6ms avg fan-out spread across 50 clients in prod, ordered replay with zero polling overhead. | Stateful connections require always-on Node hosting (not serverless functions) and single-instance room state. |
| **AI + Fallback Commentary vs. Pure AI** | Free/low-tier API quotas (100 req/day on Groq) cannot sustain 28,800 calls/day for 3-second balls. | Honest labeling (`ai` / `reused` / `fallback`), zero hallucinated stats, uninterrupted match feed during 429s/outages. | Majority of deliveries use `reused` or `fallback` text when `minIntervalMs` pacing is active (e.g., 1 AI batch per 96 min). |
| **AI Rate Limiting & Caching vs. Unthrottled Calls** | Protects limited daily budget so high-priority moderation never starves. | Priority reservations (`55` moderation / `20` ask / `10` summary / `15` commentary per 100/day) + batched commentary + template cache. | In-memory quota counters reset on backend restart. |
| **Simulated vs. Real Cricket Data** | Continuous 24/7 predictable demo stream without paid sports API keys or match-schedule downtime. | Deterministic, testable 3s cadence; runs continuously across innings and match cycles. | Fictional/simulated outcomes only — not live real-world match scores. |
| **Free-Tier Hosting (Vercel + Render + Atlas)** | Zero-cost demonstration deployment accessible without local laptop running. | Fast global CDN for React SPA; native WSS support on Render; managed Atlas replica set. | Render free tier may sleep on inactivity (cold start ~30–60s) or restart periodically; single instance only. |
| **Transaction Retries vs. Optimistic-Only Writes** | Concurrent prediction revisions and Atlas replica-set failovers trigger `WriteConflict` (code `112`) or transient errors. | Prevents lost updates and duplicate balls; handles `UnknownTransactionCommitResult` safely. | Adds retry latency (`75–600ms` backoff) during transient contention. |
| **Offline Caching (Public Only) vs. Full Offline Sync** | Let fans view the last verified scorecard cleanly when offline without risking auth/private data leaks. | Service worker caches app shell + static assets only; `localStorage` stores last 30 public balls labeled `Offline (Cached)`. | No offline queueing of predictions or chat messages; Vite-hashed assets cached after first online visit. |
| **Frontend/Backend Separation vs. Monolith** | Vercel excels at static React PWAs; Render excels at persistent Express + `ws` servers. | Independent deploys, clean API/WS boundary, clear CORS policy. | Cross-origin configuration (`CLIENT_URL`, `VITE_API_BASE_URL`, `VITE_WS_URL`) and cold-start coordination required. |
