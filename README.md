# Krikbuzz Live — Real-Time AI Cricket Match Platform

**Krikbuzz Live** is a full-stack MERN (MongoDB Atlas, Express, React, Node.js) real-time cricket simulation platform featuring WebSocket ball-by-ball streaming with ordered replay, over-run predictions with live leaderboards, rate-limited fan chat with Groq AI contextual moderation, grounded AI commentary and Q&A (`Ask the Match`), JWT authentication with role-based access control (`fan` / `admin`), PWA offline support, voice input, and in-app wicket alerts.

> **Disclaimer:** All matches in this application are **continuously simulated demo matches** (`matchId: "demo"`, India vs Australia T20). No external real-world cricket APIs are connected.

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Client["React + Vite + Tailwind PWA"]
    UI["Pages: Home, LiveMatch, Login, Register, Admin"]
    Auth["AuthContext (JWT Bearer)"]
    WSClient["useWebSocket (auto-reconnect + since=lastSeq)"]
    Cache["localStorage Offline Cache + SW Shell"]
  end

  subgraph Server["Node.js + Express + ws"]
    REST["REST API (/api/*)"]
    RBAC["JWT Auth & RBAC Middleware"]
    Sim["Singleton CricketSimulator (3s tick + tx lock)"]
    WS["WebSocketServer (/ws rooms + replay)"]
    Bus["Post-Commit EventBus"]
    AI["Groq AI Client (Priority Queue + Grounding)"]
  end

  subgraph Data["External Services"]
    Atlas["MongoDB Atlas (KrikbuzzLiveDB)"]
    Groq["Groq API (qwen/qwen3.8-27b)"]
  end

  UI --> REST
  Auth --> REST
  WSClient <--> WS
  REST --> RBAC
  REST --> Atlas
  Sim --> Atlas
  Sim --> Bus
  Bus --> WS
  Bus --> AI
  AI --> Groq
  AI --> Atlas
  AI --> Bus
```

---

## Technology Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS 4, React Router 7, Axios, Web Speech API (optional voice input), Service Worker + Web App Manifest (PWA)
- **Backend:** Node.js 20+, Express 5, `ws` WebSocket Server, Mongoose 9, `bcryptjs`, `jsonwebtoken`
- **Database:** MongoDB Atlas (`KrikbuzzLiveDB`) with multi-document ACID transactions
- **AI Provider:** Groq Chat Completions API (`qwen/qwen3.8-27b` configurable via env)

---

## Key Features

- **Continuous Match Simulator:** Generates one delivery every 3 seconds, persists `Ball` and `Match` updates atomically inside a MongoDB transaction, handles wides/no-balls/wickets/strike rotation/20-over innings transitions, and cycles continuously with monotonic `seq`.
- **Reliable WebSockets:** Single `/ws?matchId=demo&since=<seq>` endpoint with room isolation, heartbeat ping/pong, slow-client protection, backpressure-aware ordered replay, and zero-gap buffering.
- **Predictions & Live Leaderboard:** Over-run bucket predictions (`0-5`, `6-10`, `11+`), automatic lock on the first delivery of an over (including extras), exact-once scoring (`10` exact / `3` adjacent / `0` miss), and live public leaderboard.
- **Moderated Real-Time Fan Chat:** 5 accepted messages / 10 seconds (+ separate attempt limiter), Layer 1 deterministic filter + Layer 2 Groq AI contextual moderation failing closed (`HTTP 503` if AI unavailable, `HTTP 422` on abusive content), XSS-safe plain-text rendering.
- **Grounded AI Suite:**
  - Ball-by-ball commentary (async batched queue, strict fact/number validator, explicit `AI Commentary` vs `Fallback Commentary` labels).
  - **Ask the Match** Q&A computed directly from MongoDB match statistics (with optional browser voice input).
  - **AI Innings Summary** (3 factual highlights per unique `inningsId`, broadcast via `innings_summary`).
- **Authentication & RBAC:** HS256 JWT Bearer tokens, bcrypt password hashing, public signup forced to `fan`, env-based admin provisioning script, admin-only manual simulator endpoint, and AuthContext with safe expired-session handling.
- **PWA & Bonus UX:** Installable manifest + PNG/SVG icons, service worker caching only public static assets (never `/api/`, `/ws`, or `Authorization` requests), offline cached scorecard clearly labeled `Offline (Cached)`, and opt-in foreground in-app wicket alerts (not background Web Push).

---

## Folder Structure

```text
cricket/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── app.js
│       ├── server.js
│       ├── config/         (aiConfig.js, authConfig.js, db.js)
│       ├── controllers/    (ask, auth, chat, health, match, prediction)
│       ├── middleware/     (auth, authRateLimit, error, identity)
│       ├── models/         (Ball, ChatMessage, InningsSummary, Match, Prediction, User)
│       ├── routes/         (ask, auth, chat, health, match, prediction)
│       ├── scripts/        (provisionAdmin.js)
│       ├── services/       (ask, chat, commentary, cricketEngine, cricketSimulator, groqClient, inningsSummary, moderation, prediction, predictionScoring, rateLimit)
│       ├── tests/          (ai, auth, chat, cricketEngine, part7, predictions, simulatorAndApi, websocket)
│       ├── utils/          (eventBus.js)
│       └── websocket/      (wsServer.js)
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vercel.json
    ├── public/             (manifest.webmanifest, sw.js, icons/)
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── index.css
        ├── components/     (AskMatch, BallHistory, BattingTable, ChatInput, ChatMessage, FanChat, Footer, InningsSummaryCard, Leaderboard, MatchCard, Navbar, PredictionCard, PredictionHistory, ProtectedRoute, Scoreboard, TeamFlag)
        ├── context/        (AuthContext.jsx)
        ├── hooks/          (useAskMatch, useChat, useHealthCheck, useMatch, usePredictions, useWebSocket, useWicketAlerts)
        ├── pages/          (AdminDashboard, Home, LiveMatch, Login, Register)
        ├── services/       (ai, api, auth, chat, health, match, prediction)
        └── utils/          (offlineCache.js)
```

---

## Installation & Local Setup

### Prerequisites
- Node.js `>= 20`
- MongoDB Atlas cluster URI (replica set required for transactions)
- Groq API key

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env
# Edit backend/.env with your real MONGO_URI, JWT_SECRET (>=32 chars), and GROQ_API_KEY
npm run dev
```

Generate a strong `JWT_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Provision an admin account securely (PowerShell):
```powershell
cd backend
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="YourStrongPassword123!"
$env:ADMIN_NAME="Krikbuzz Admin"
npm run provision-admin
```

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:5173`.

---

## Environment Variables

### Backend (`backend/.env`)
| Variable | Purpose |
|---|---|
| `PORT` | HTTP/WebSocket port (default `5000`) |
| `NODE_ENV` | `development` or `production` |
| `MONGO_URI` | MongoDB Atlas `mongodb+srv://` connection string |
| `DB_NAME` | Database name (default `KrikbuzzLiveDB`) |
| `CLIENT_URL` | Allowed CORS origin(s), comma-separated for production + preview URLs |
| `SIMULATOR_ENABLED` | Set `false` to disable automatic background loop |
| `SIMULATOR_INTERVAL_MS` | Delivery interval in ms (default `3000`) |
| `JWT_SECRET` | Random secret (`>= 32` chars) for HS256 JWT signing |
| `JWT_EXPIRES_IN` | Token expiration (default `24h`) |
| `BCRYPT_ROUNDS` | Bcrypt salt rounds (default `12`) |
| `GROQ_API_KEY` | Groq API key (never commit) |
| `GROQ_MODEL` | Model ID (e.g., `qwen/qwen3.8-27b`) |
| `GROQ_BASE_URL` | Groq OpenAI-compatible base URL |
| `AI_TIMEOUT_MS` | Request timeout in ms (default `8000`) |
| `AI_MAX_RETRIES` | Retry cap for high/normal calls (default `2`) |
| `AI_MAX_CONCURRENCY` | Max concurrent Groq calls (default `3`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Used only when running `npm run provision-admin` |

### Frontend (`frontend/.env`)
| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Backend HTTPS/HTTP URL (e.g., `https://api.example.com`) |
| `VITE_WS_URL` | Backend WSS/WS URL (e.g., `wss://api.example.com/ws`) |

---

## API Documentation

| Method | Endpoint | Auth / Role | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{"status":"ok"}` |
| `GET` | `/api/health/details` | Public | DB status, environment, uptime |
| `POST` | `/api/auth/signup` | Public (rate-limited) | Creates a `fan` account; returns `{ token, user }` |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticates user; returns `{ token, user }` |
| `GET` | `/api/auth/me` | Bearer JWT | Returns current `{ user }` |
| `GET` | `/api/matches` | Public | Lists matches (`{"matches":[...]}`) |
| `GET` | `/api/matches/:id` | Public | Single match snapshot |
| `GET` | `/api/matches/:id/balls?since=0` | Public | Ordered deliveries with `seq > since` |
| `GET` | `/api/matches/:id/innings-summaries` | Public | Persisted 3-highlight innings summaries |
| `POST` | `/api/matches/:id/predictions` | `fan` only | Submit `{ innings, over, bucket }` |
| `GET` | `/api/matches/:id/predictions/window` | Optional JWT | Active/upcoming prediction window |
| `GET` | `/api/matches/:id/predictions/history` | Bearer JWT | Authenticated user's prediction history |
| `GET` | `/api/matches/:id/leaderboard` | Public | Live ranked leaderboard (excludes test/dev records) |
| `POST` | `/api/matches/:id/chat` | `fan` or `admin` | Submit `{ text }` (AI-moderated, rate-limited) |
| `GET` | `/api/matches/:id/chat?limit=50&before=` | Optional JWT | Paginated accepted chat messages |
| `POST` | `/api/matches/:id/ask` | Public | Grounded Q&A `{ question }` |
| `POST` | `/api/matches/:id/simulate` | `admin` only | Trigger one delivery on singleton simulator |
| `GET` | `/api/matches/:id/admin/status` | `admin` only | Real simulator & match status for Admin Dashboard |
| `WS` | `/ws?matchId=demo&since=0` | Public | Live events + ordered replay (`ball`, `commentary_update`, `innings_summary`, `prediction_window`, `prediction_result`, `leaderboard_update`, `chat`) |

---

## WebSocket Reconnection Strategy

1. Client loads initial snapshot via REST and tracks the highest verified ball sequence (`lastSeqRef`) plus a `Set` of seen sequences (`seenSeqsRef`).
2. Client connects to `/ws?matchId=demo&since=<lastSeq>`.
3. Server immediately registers the client with `replaying: true` (buffering any concurrent live balls), queries `seq > since`, streams missed deliveries in ascending order with TCP backpressure yielding when `bufferedAmount > 512 KB`, synchronously drains buffered live balls without any `await`, flips `replaying: false`, and emits `replay_complete`.
4. On disconnect, client retries with exponential backoff (1s → 15s + jitter) and automatically recovers missed balls, innings summaries, predictions, and chat.

---

## Prediction Scoring Algorithm

- **Buckets (total runs in the over, including wides & no-balls):** `0-5`, `6-10`, `11+`
- **Scoring:** Exact bucket match = **10 pts**; Adjacent bucket = **3 pts**; Non-adjacent = **0 pts**
- **Locking:** Before ball 1 of an over, that over is open. As soon as ball 1 (legal, wide, or no-ball) commits, it locks and the upcoming over opens. Scoring runs atomically once per prediction (`status: "pending" → "scored"`).

---

## AI Hallucination Prevention

- **Commentary:** Strict regex & numeric allow-list validator blocks invented shots, bowling speeds, dismissal methods, fielding positions, milestones (`duck`, `fifty`, `century`), wrong `first ball` references, uninvolved players, unverified numbers, and lead/trail phrases (e.g., `"lead by"`, `"lead India by"`). Failed checks emit deterministic templates explicitly tagged `commentarySource: "fallback"`.
- **Ask the Match:** LLM classifies intent only (with rule fallback); all numerical answers are computed strictly from MongoDB documents.
- **Innings Summary:** Backend calculates all stats from persisted `Ball` documents and validates every number in the 3 highlights before saving.
- **Quota Scheduler:** `GroqClient` prioritizes `high` (moderation / Ask) > `normal` (innings summary) > `low` (commentary), honors `Retry-After`, defers low-priority commentary under low quota, and batches up to 3 deliveries per commentary request.

---

## Running Tests & Build

```bash
# Backend unit, integration, RBAC & 50-client WebSocket load test
cd backend && npm test

# Frontend production build
cd frontend && npm run build
```

Latest verified run:
- **Backend:** `65 / 65` passed (`14` suites, `0` failed)
- **50-Client WS Load Test:** `50 clients × 5 balls (250 deliveries)` → `min=4ms`, `avg=14.72ms`, `p95=24ms`, `max=26ms`, zero duplicates
- **Frontend Build:** `vite build` succeeded in `423ms`

---

## Deployment Instructions

### Backend (Always-On Node Host Supporting WebSockets — e.g. Render / Railway / Fly.io)
1. Set root directory to `backend`.
2. Build command: `npm install`. Start command: `npm start`.
3. Configure all production env vars (`NODE_ENV=production`, `MONGO_URI`, `DB_NAME`, `JWT_SECRET`, `GROQ_API_KEY`, `GROQ_MODEL`, `CLIENT_URL=https://<your-vercel-app>.vercel.app`).
4. Run **one instance only** so only one simulator loop runs against Atlas (or set `SIMULATOR_ENABLED=false` on extra replicas).
5. Health check path: `/api/health`.

### Frontend (Vercel)
1. Set root directory to `frontend`. `frontend/vercel.json` handles SPA route rewrites and sets `no-cache` on `/sw.js`.
2. Configure `VITE_API_BASE_URL=https://<your-backend-host>` and `VITE_WS_URL=wss://<your-backend-host>/ws`.
3. Deploy via Vercel dashboard or CLI.

---

## Scalability Considerations

- **Horizontal scaling:** Current architecture uses an in-memory `EventEmitter`, rate limiter, and AI queue on a single instance. For multi-instance scale, introduce Redis Pub/Sub (for WS fan-out) and Redis-backed rate limiting, and isolate the simulator into a dedicated singleton worker.
- **Historical replay size:** Large matches benefit from limiting default initial REST/WS window or paginating older balls while keeping recent overs instant.

---

## Known Limitations

- In-app wicket alerts are foreground-only toasts (background Web Push with VAPID/subscriptions is not implemented).
- JWT is stored in `localStorage` rather than `HttpOnly` cookies (relies on React XSS escaping).
- No refresh tokens or Redis token blocklist (tokens expire after `24h`, deleted users are rejected immediately via DB lookup).
- Service worker caches Vite-hashed JS/CSS on first online visit rather than precaching at install time.
