# Krikbuzz Live

[![Live App](https://img.shields.io/badge/Live%20App-Vercel-000000?logo=vercel)](https://krikbuzz-live-gray.vercel.app)
[![Backend API](https://img.shields.io/badge/Backend%20API-Render-46E3B7?logo=render&logoColor=000)](https://krikbuzz-live-w07t.onrender.com/api/health)
[![GitHub](https://img.shields.io/badge/GitHub-krikbuzz--live-181717?logo=github)](https://github.com/SarveshYadav-46/krikbuzz-live)

- **GitHub Repository:** https://github.com/SarveshYadav-46/krikbuzz-live
- **Live Application (Frontend):** https://krikbuzz-live-gray.vercel.app
- **Backend API:** https://krikbuzz-live-w07t.onrender.com
- **WebSocket Endpoint:** `wss://krikbuzz-live-w07t.onrender.com/ws?matchId=demo&since=0`
- **Health Check:** https://krikbuzz-live-w07t.onrender.com/api/health
- **Companion Docs:** [ARCHITECTURE.md](ARCHITECTURE.md) · [AI_USAGE_LOG.md](AI_USAGE_LOG.md)

**Krikbuzz Live** is a full-stack MERN (MongoDB Atlas, Express, React, Node.js) real-time cricket simulation platform featuring WebSocket ball-by-ball streaming with zero-gap ordered replay, over-run predictions with live leaderboards, rate-limited fan chat with two-layer AI contextual moderation, grounded AI commentary and Q&A (`Ask the Match`), AI innings summaries, JWT authentication with role-based access control (`fan` / `admin`), a global Day/Night theme, a responsive multi-panel dashboard, and PWA offline shell caching.

> **Disclaimer:** All matches in this application are **continuously simulated T20 demo matches** (`matchId: "demo"`, India vs Australia). No external real-world cricket broadcast APIs are connected.

---

## Table of Contents

1. [Technology Stack](#technology-stack)
2. [Frontend & Dashboard Features](#frontend--dashboard-features)
3. [Feature Status Matrix](#feature-status-matrix)
4. [Folder Structure](#folder-structure)
5. [Local Installation & Setup (Unix, PowerShell, CMD)](#local-installation--setup)
6. [Environment Variables](#environment-variables)
7. [Reviewer Test Accounts & Security Assessment](#reviewer-test-accounts--security-assessment)
8. [API Endpoints, WebSocket Events & AI Tools](#api-endpoints-websocket-events--ai-tools)
9. [AI Integration Status (Groq & Gemini)](#ai-integration-status-groq--gemini)
10. [Prediction Rules & Scoring](#prediction-rules--scoring)
11. [Testing, Build & Production 50-Client Benchmark](#testing-build--production-50-client-benchmark)
12. [Clean-Browser Production Verification](#clean-browser-production-verification)
13. [Hosting Limitations & Availability (Through 31 January 2027)](#hosting-limitations--availability-through-31-january-2027)
14. [Final Submission Audit](#final-submission-audit)
15. [Documentation Links](#documentation-links)

---

## Technology Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS 4, React Router 7, Axios, Web Speech API (optional voice input), Service Worker + Web App Manifest (PWA)
- **Backend:** Node.js `>= 20`, Express 5, `ws` WebSocket Server, Mongoose 9, `bcryptjs`, `jsonwebtoken`, `cors`, `dotenv`
- **Database:** MongoDB Atlas (`KrikbuzzLiveDB` replica set with multi-document ACID transactions and retry handling in `mongoTransaction.js`)
- **AI Providers (Source-Verified):**
  - Multi-provider failover manager (`AiProviderManager`) ordered by `AI_PROVIDER_ORDER` (default: `gemini,groq`)
  - **Groq API** (`groqClient.js`, OpenAI-compatible HTTP, `qwen/qwen3.8-27b`) — **Active & healthy in production**
  - **Google Gemini** (`geminiClient.js`, `@google/genai` SDK) — **Implemented and unit-tested; currently unconfigured in production** (and `GEMINI_MODEL` is empty locally)
  - **Optional custom OpenAI-compatible secondary** (`SECONDARY_AI_*`) — Supported via environment variables; unconfigured in production

---

## Frontend & Dashboard Features

All live-match UI features below are implemented in the current repository and deployed at https://krikbuzz-live-gray.vercel.app:

- **Global Day/Night Theme:** `ThemeContext.jsx`, `useTheme.js`, and `ThemeToggle.jsx` toggle between dark (`data-theme="dark"`, `.dark` class, `theme-color: #060B16`) and light (`data-theme="light"`, `theme-color: #F1F5F9`) modes with an inline no-flash script in `frontend/index.html`.
- **Persistent Theme Preference:** Theme choice is saved in `localStorage` under `krikbuzz-theme`, falls back to `prefers-color-scheme: light` (or dark default), and synchronizes across open tabs via the browser `storage` event.
- **Compact Sticky Scoreboard:** `CompactScoreboard.jsx` pins live team scores, wickets, overs, current batters (`striker*`, `nonStriker`), CRR, RRR/target in innings 2 only, opponent summary, and connection status (`Live`, `Reconnecting`, `Cached (Offline)`, or `Disconnected`). The separate Recent Balls row was removed to give maximum vertical space to commentary.
- **Current Bowler & Over Indicators:** `CurrentBatters.jsx` keeps the batting pair + striker highlighting and displays the active bowler name/team on the left with the current over's delivery indicators on the right (6 legal-ball slots with dashed placeholders, extra `Wd`/`Nb` circles without consuming legal slots, actual `{over}.{ball}` labels below each circle, auto-reset per over/innings/cycle).
- **Expanded Ball-by-Ball Commentary:** On the Live Match tab, the Quick Prediction card was removed (preserved in the dedicated **Over Predictions** section) so `CommentaryPanel.jsx` fills the remaining vertical space (`min-h-[260px] flex-1`) with independent scrolling, newest deliveries first, color-coded outcome pills, sequence numbers, and honest `AI` / `Reused` / `Fallback` labels.
- **Collapsible Full Scorecard:** Inside the **Full Scorecard** tab, an **Innings 1 / Innings 2 selector** sits above both **Full Batting Scorecard** (`BattingTable.jsx`) and **Full Bowling Scorecard** (`BowlingTable.jsx`, displaying `O`, `M`, `R`, `W`, `ECON`, plus `wd`/`nb`). Both accordions default to expanded, toggle independently with chevron-up/down icons and smooth CSS Grid transitions, highlight active batter/bowler, label partial legacy bowling innings honestly, and preserve expand/collapse state across live WebSocket updates.
- **Collapsible Navigation:** `DashboardSidebar.jsx` provides a desktop-expandable sidebar (`200px` expanded ↔ `64px` icon rail collapsed, persisted in `localStorage` under `krikbuzz-sidebar-collapsed`) switching between `Live Match`, `Full Scorecard`, `Over Predictions`, `Leaderboard`, `Prediction History`, and `AI Innings Summary`.
- **Right-Side Live Chat:** `ChatSidebar.jsx` pins a `320px` live fan chat panel on desktop viewports (`>= 1200px`) and renders an overlay drawer below `1200px` (dismissible with `Escape`), tracking unread messages when closed.
- **Floating AI Assistant:** `AIAssistantDrawer.jsx` renders a floating `Ask AI` trigger (positioned above mobile bottom nav and shifted left when the desktop chat sidebar is open) that opens a slide-over drawer hosting `AskMatch` grounded in MongoDB stats.
- **Mobile Navigation:** `MobileNavigation.jsx` provides a 6-item bottom navigation bar below the `md` breakpoint (`Live`, `Score`, `Predict`, `Rank`, `History`, `AI Sum`).
- **Responsive Dashboard:** `DashboardLayout.jsx` uses a `100dvh` flex shell that adapts cleanly across mobile (`390x844` verified with zero page-level horizontal overflow), tablet (compact icon rail), and desktop (3-column layout).
- **PWA & Offline Support:** Installable `manifest.webmanifest`, icons (`192px`, `512px`, `SVG`), and `sw.js` (`CACHE_NAME = "krikbuzz-shell-v2"`) caching only public static assets (never `/api/`, `/ws`, `/auth`, `/login`, or `Authorization` requests), paired with `localStorage` public scorecard caching labeled `Cached (Offline)`.

---

## Feature Status Matrix

> **Note:** The original external hiring assignment rubric/PDF is **not stored in this repository**. Items below reflect every core requirement evidenced in the codebase and README plus implemented bonus features.

### Core Platform Features

| Feature | Status | Notes |
|---|---|---|
| Live T20 Match Simulator (3s tick, Atlas ACID tx) | Verified / Completed | Running continuously in prod (`lastSeq: 8813+`, `0` seq gaps across 153 checked balls) |
| Batting & Bowling Statistics (T20 4-over cap, maidens, run-outs) | Verified / Completed | Full `bowlingStats`, `firstInningsBattingStats`, `firstInningsBowlingStats`, legacy partial-innings labeling, 7 regression tests |
| Live Match Over Indicators & Full-Height Commentary | Verified / Completed | 6 legal slots + extra `Wd`/`Nb` circles + `{over}.{ball}` labels; Quick Prediction removed from Live Match only |
| Collapsible Full Scorecard (Innings 1/2, Batting + Bowling) | Verified / Completed | Independent chevron accordions, both expanded by default, state preserved on WS updates |
| WebSocket Hub, Room Isolation & Zero-Gap Replay | Verified / Completed | Backpressure-aware replay + live buffer drain verified (`52/52` replay in prod) |
| 50-Client Production WS Latency (`< 1s` all deliveries) | **FAIL** (Infra / Transport) | Run 1 (`seq 7152–7211`): `2977/3000`, `23` missed, `1327/2977` >1s. Run 2 (`seq 7417–7476`): `3000/3000`, `0` missed/dup/out-of-order/disconnect, `avg=259.99ms`, `p95=252ms`, **`101/3000` >1s** (`seq 7431` spike). Server telemetry proved `peakBufferedBytes: 0` & `avgBroadcastMs: 2.75ms`; DB `txDurationMs: 946.78ms` (~`238.5ms`/RT to Atlas Mumbai) |
| Over Predictions (`0-5`, `6-10`, `11+`) & Exact-Once Scoring | Verified / Completed | Tested live in prod (`cycle-30-inn-1` over `9`: predicted `6-10`, actual `2` (`0-5`), auto-scored `3` pts) |
| Live Ranked Leaderboard | Verified / Completed | Verified live in prod (`4` players; `QA Reviewer Fan` ranked `#2` with `3` pts) |
| Fan Chat (`5/10s` accepted, `12/30s` attempts) | Verified / Completed | Clean message accepted (`201`) and persisted in prod chat history |
| Two-Layer AI Moderation (Fail-Closed HTTP `503`) | Verified / Completed | Verified live in prod: clean message (`201`), abusive Layer 1 message rejected (`422 MODERATION_REJECTED`, absent from history) |
| Grounded AI Commentary (`ai` / `reused` / `fallback` labels) | Verified / Completed | Real Groq-generated lines confirmed in prod (`seq 6798–6803`, `provider: "groq"`, `status: "completed"`); `aiBatches: 1, aiLines: 6` per `96 min` window |
| Ask the Match Grounded Q&A | Verified / Completed | Verified live in browser (`Groq Classifier`) and API (`top_scorer` → Virat Kohli `38` off `24`) |
| AI Innings Summary (3 factual highlights) | Verified / Completed | Real Groq AI summaries confirmed in prod (`cycle-29-inn-1`, `cycle-28-inn-1`) |
| Auth & RBAC (`fan` / `admin`) | Verified / Completed | Verified live in prod: signup role escalation blocked (`role: "fan"`), `/auth/me` (`200`), fan→`/simulate` (`403`), fan→`/admin/status` (`403`) |
| Dedicated Reviewer `fan` & `admin` Credentials in README | Not Verified | Public signup & QA fan account verified; **no production admin credentials created/committed** without owner approval |
| Exact Assignment Contract Parity (endpoints/events/AI tools) | Not Verified | Original assignment prompt document not present in repository for side-by-side comparison |
| Credential Rotation Confirmation (post-exposure) | Not Verified | Clean Git scan alone cannot confirm dashboard key rotation; requires manual owner verification |

### Bonus & UX Features Implemented

| Feature | Status | Notes |
|---|---|---|
| Global Day/Night Theme + Persistence | Verified / Completed | Persisted in `localStorage` (`krikbuzz-theme`); verified across reload in clean browser |
| Redesigned Responsive Dashboard Shell | Verified / Completed | Compact sticky scoreboard, collapsible sidebar, right-side chat, mobile bottom nav |
| Floating AI Assistant Drawer | Verified / Completed | Accessible from all dashboard tabs without blocking chat input |
| Optional Browser Voice Input (`Ask the Match`) | Implemented | Uses browser Web Speech API when supported (not tested with microphone in headless browser) |
| Installable PWA Shell & Public Offline Cache | Verified / Completed | `/manifest.webmanifest` and `/sw.js` return HTTP `200`; `sw.js` served with `no-cache` |
| Foreground In-App Wicket Alerts | Implemented | Opt-in toast notifications (`useWicketAlerts.js`); background Web Push/VAPID not implemented |
| Multi-Provider AI Failover Manager | Verified (Code) / Partial (Prod) | `gemini -> groq` failover and budgets verified by tests; Gemini unconfigured in production |
| Admin Dashboard (`/admin`) | Implemented | Protected route with live simulator status and manual delivery trigger (not logged in during read-only QA) |

---

## Folder Structure

Matches the current repository layout on disk:

```text
cricket/
├── .gitignore
├── AI_USAGE_LOG.md
├── ARCHITECTURE.md
├── README.md
├── backend/
│   ├── .env.example
│   ├── .gitignore
│   ├── package.json
│   ├── package-lock.json
│   └── src/
│       ├── app.js
│       ├── server.js
│       ├── config/
│       │   ├── aiConfig.js
│       │   ├── authConfig.js
│       │   └── db.js
│       ├── controllers/
│       │   ├── askController.js
│       │   ├── authController.js
│       │   ├── chatController.js
│       │   ├── healthController.js
│       │   ├── matchController.js
│       │   └── predictionController.js
│       ├── middleware/
│       │   ├── authMiddleware.js
│       │   ├── authRateLimit.js
│       │   ├── errorMiddleware.js
│       │   └── identityMiddleware.js
│       ├── models/
│       │   ├── Ball.js
│       │   ├── ChatMessage.js
│       │   ├── InningsSummary.js
│       │   ├── Match.js
│       │   ├── Prediction.js
│       │   └── User.js
│       ├── routes/
│       │   ├── askRoutes.js
│       │   ├── authRoutes.js
│       │   ├── chatRoutes.js
│       │   ├── healthRoutes.js
│       │   ├── matchRoutes.js
│       │   └── predictionRoutes.js
│       ├── scripts/
│       │   ├── provisionAdmin.js
│       │   └── verifyGemini.js
│       ├── services/
│       │   ├── aiProviderManager.js
│       │   ├── askService.js
│       │   ├── chatService.js
│       │   ├── commentaryService.js
│       │   ├── cricketEngine.js
│       │   ├── cricketSimulator.js
│       │   ├── geminiClient.js
│       │   ├── groqClient.js
│       │   ├── inningsSummaryService.js
│       │   ├── moderationService.js
│       │   ├── predictionScoring.js
│       │   ├── predictionService.js
│       │   └── rateLimitService.js
│       ├── tests/
│       │   ├── ai.test.js
│       │   ├── auth.test.js
│       │   ├── chat.test.js
│       │   ├── cricketEngine.test.js
│       │   ├── multiProvider.test.js
│       │   ├── part7.test.js
│       │   ├── predictions.test.js
│       │   ├── quotaStrategy.test.js
│       │   ├── simulatorAndApi.test.js
│       │   └── websocket.test.js
│       ├── utils/
│       │   ├── eventBus.js
│       │   └── mongoTransaction.js
│       └── websocket/
│           └── wsServer.js
└── frontend/
    ├── .env.example
    ├── .gitignore
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── vercel.json
    ├── vite.config.js
    ├── public/
    │   ├── manifest.webmanifest
    │   ├── sw.js
    │   └── icons/
    │       ├── icon-192.png
    │       ├── icon-512.png
    │       └── icon.svg
    └── src/
        ├── App.jsx
        ├── index.css
        ├── main.jsx
        ├── assets/
        ├── components/
        │   ├── AskMatch.jsx
        │   ├── BallHistory.jsx
        │   ├── BattingTable.jsx
        │   ├── BowlingTable.jsx
        │   ├── ChatInput.jsx
        │   ├── ChatMessage.jsx
        │   ├── FanChat.jsx
        │   ├── Footer.jsx
        │   ├── Icons.jsx
        │   ├── InningsSummaryCard.jsx
        │   ├── Leaderboard.jsx
        │   ├── MatchCard.jsx
        │   ├── Navbar.jsx
        │   ├── PredictionCard.jsx
        │   ├── PredictionHistory.jsx
        │   ├── ProtectedRoute.jsx
        │   ├── Scoreboard.jsx
        │   ├── TeamFlag.jsx
        │   ├── ThemeToggle.jsx
        │   └── dashboard/
        │       ├── AIAssistantDrawer.jsx
        │       ├── ChatSidebar.jsx
        │       ├── CommentaryPanel.jsx
        │       ├── CompactScoreboard.jsx
        │       ├── CurrentBatters.jsx
        │       ├── DashboardLayout.jsx
        │       ├── DashboardNavbar.jsx
        │       ├── DashboardSidebar.jsx
        │       └── MobileNavigation.jsx
        ├── context/
        │   ├── AuthContext.jsx
        │   └── ThemeContext.jsx
        ├── hooks/
        │   ├── useAskMatch.js
        │   ├── useChat.js
        │   ├── useHealthCheck.js
        │   ├── useMatch.js
        │   ├── usePredictions.js
        │   ├── useTheme.js
        │   ├── useWebSocket.js
        │   └── useWicketAlerts.js
        ├── pages/
        │   ├── AdminDashboard.jsx
        │   ├── Home.jsx
        │   ├── LiveMatch.jsx
        │   ├── Login.jsx
        │   └── Register.jsx
        ├── services/
        │   ├── aiService.js
        │   ├── api.js
        │   ├── authService.js
        │   ├── chatService.js
        │   ├── healthService.js
        │   ├── matchService.js
        │   └── predictionService.js
        └── utils/
            └── offlineCache.js
```

---

## Local Installation & Setup

### Prerequisites
- Node.js `>= 20`
- MongoDB Atlas cluster URI (replica set required for multi-document ACID transactions)
- Groq API key (and optional Gemini API key + verified Gemini model ID)

Clone the repository:

```bash
git clone https://github.com/SarveshYadav-46/krikbuzz-live.git
cd krikbuzz-live
```

### 1. Backend Setup

#### Unix / macOS (Bash / Zsh)
```bash
cd backend
npm install
cp .env.example .env
# Edit backend/.env with MONGO_URI, JWT_SECRET (>= 32 chars), GROQ_API_KEY, GROQ_MODEL, CLIENT_URL
npm run dev
```

#### Windows PowerShell
```powershell
cd backend
npm install
Copy-Item .env.example .env
# Edit backend\.env with MONGO_URI, JWT_SECRET (>= 32 chars), GROQ_API_KEY, GROQ_MODEL, CLIENT_URL
npm run dev
```

#### Windows Command Prompt (CMD)
```cmd
cd backend
npm install
copy .env.example .env
rem Edit backend\.env with MONGO_URI, JWT_SECRET (>= 32 chars), GROQ_API_KEY, GROQ_MODEL, CLIENT_URL
npm run dev
```

Generate a strong `JWT_SECRET` (works on Unix, PowerShell, and CMD):
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 2. Provision an Admin Account (Optional / Local)

#### Unix / macOS (Bash / Zsh)
```bash
cd backend
ADMIN_EMAIL="admin@example.com" ADMIN_PASSWORD="YourStrongPassword123!" ADMIN_NAME="Krikbuzz Admin" npm run provision-admin
```

#### Windows PowerShell
```powershell
cd backend
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="YourStrongPassword123!"
$env:ADMIN_NAME="Krikbuzz Admin"
npm run provision-admin
```

#### Windows Command Prompt (CMD)
```cmd
cd backend
set ADMIN_EMAIL=admin@example.com
set ADMIN_PASSWORD=YourStrongPassword123!
set ADMIN_NAME=Krikbuzz Admin
npm run provision-admin
```

### 3. Frontend Setup

#### Unix / macOS (Bash / Zsh)
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

#### Windows PowerShell
```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

#### Windows Command Prompt (CMD)
```cmd
cd frontend
npm install
copy .env.example .env
npm run dev
```

Open `http://localhost:5173`.

---

## Environment Variables

Copy `backend/.env.example` → `backend/.env` and `frontend/.env.example` → `frontend/.env`. Replace all placeholder values locally or in Render / Vercel dashboards. Real `.env` files are excluded by `.gitignore`.

### Backend (`backend/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `PORT` | No | HTTP/WebSocket port (default `5000`) |
| `NODE_ENV` | No | `development` or `production` |
| `MONGO_URI` | Yes | MongoDB Atlas `mongodb+srv://` connection string |
| `DB_NAME` | No | Database name (default `KrikbuzzLiveDB`) |
| `CLIENT_URL` | Yes | Allowed CORS origin(s), comma-separated |
| `SIMULATOR_ENABLED` | No | Set `false` to disable automatic delivery loop |
| `SIMULATOR_INTERVAL_MS` | No | Delivery interval in ms (default `3000`) |
| `AI_PROVIDER_ORDER` | No | Failover order (default `gemini,groq`) |
| `GEMINI_API_KEY` | Optional | Google Gemini API key (never commit) |
| `GEMINI_MODEL` | Optional | Verified Gemini model ID (both key and model required to enable) |
| `GEMINI_DAILY_REQUEST_LIMIT` | No | Default `100` (sub-budgets: commentary `15`, summary `10`, ask `20`, moderation reserve `55`) |
| `GROQ_API_KEY` | Yes* | Groq API key (*at least one AI provider required for live moderation) |
| `GROQ_MODEL` | Yes* | Model ID (e.g., `qwen/qwen3.8-27b`) |
| `GROQ_BASE_URL` | No | Default `https://api.groq.com/openai/v1` |
| `AI_TIMEOUT_MS` | No | Request timeout in ms (default `8000`) |
| `AI_MAX_RETRIES` | No | Retry cap (default `2`) |
| `AI_MAX_CONCURRENCY` | No | Max concurrent AI calls (default `3`) |
| `AI_DAILY_REQUEST_LIMIT` | No | Default `100` (sub-budgets: commentary `15`, summary `10`, ask `20`, moderation reserve `55`) |
| `AI_COMMENTARY_MODE` | No | `batched` (default), `key_moments`, or `disabled` |
| `AI_COMMENTARY_BATCH_SIZE` | No | Default `6` |
| `AI_COMMENTARY_BATCH_WINDOW_MS` | No | Default `16500` |
| `AI_COMMENTARY_MIN_INTERVAL_MS` | No | Optional override; defaults to `floor(86400000 / commentaryLimit)` (`96 min` for `15/day`) |
| `SECONDARY_AI_*` | Optional | Custom OpenAI-compatible secondary provider adapter |
| `JWT_SECRET` | Yes | Random secret (`>= 32` chars) for HS256 JWT signing |
| `JWT_EXPIRES_IN` | No | Token lifetime (default `24h`) |
| `BCRYPT_ROUNDS` | No | Bcrypt salt rounds (default `12`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Script only | Used strictly by `npm run provision-admin` |

### Frontend (`frontend/.env`)

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Backend HTTP/HTTPS origin (e.g., `https://krikbuzz-live-w07t.onrender.com`) |
| `VITE_WS_URL` | Backend WS/WSS URL (e.g., `wss://krikbuzz-live-w07t.onrender.com/ws`) |

---

## Reviewer Test Accounts & Security Assessment

> **Security Policy:** Personal credentials, infrastructure secrets, and production admin passwords are **never committed** to this public GitHub repository.

| Role | How Reviewers Access | Credentials in Repo? |
|---|---|---|
| **`fan`** | Register a fresh reviewer account at https://krikbuzz-live-gray.vercel.app/register (public signup always enforces `role: "fan"`). | No pre-seeded password committed; provide a dedicated throwaway account privately via the submission form if required. |
| **`admin`** | Dedicated account created exclusively via `npm run provision-admin` (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` env vars). | **No — intentionally withheld from public Git.** Share a dedicated, isolated reviewer admin login **privately** inside the hiring submission form. |

### Security Implications of Publishing an Admin Login in a Public Repo

Publishing working `admin` credentials in a public GitHub repository introduces real operational and security risks:
1. **Unauthorized Privileged Actions:** Any visitor or automated scanner can call `POST /api/matches/:id/simulate` and `GET /api/matches/:id/admin/status`.
2. **State Corruption & Quota Exhaustion:** Attackers could trigger rapid manual deliveries, advance match cycles unexpectedly, increase MongoDB Atlas write volume, and drain the daily `100 req/day` Groq AI quota (indirectly breaking live chat moderation because moderation fails closed with HTTP `503`).
3. **Diagnostic Exposure:** Admin status endpoints expose internal simulator and AI configuration state that should not be trivially scraped.
4. **Credential Reuse Risk:** Even throwaway passwords encourage risky copy-paste habits; never reuse personal or infrastructure passwords.
5. **Recommended Mitigation:** Keep admin passwords strictly out of Git, share **dedicated, least-privilege reviewer credentials** privately through the submission form, monitor `/api/health/details`, and **rotate or delete** the reviewer admin account after evaluation completes.

---

## API Endpoints, WebSocket Events & AI Tools

> **Assignment Comparison Note:** Because the original external assignment specification document is **not stored in this repository**, exact 1-to-1 string parity against the prompt's required endpoint/event/tool names is **NOT VERIFIED** inside this audit. Below is the **exact, verified contract implemented in source code** (`backend/src/routes/*.js`, `backend/src/websocket/wsServer.js`, `backend/src/services/askService.js`).

### REST API Endpoints (Verified from `backend/src/routes/*.js`)

| Method | Endpoint | Auth / Role | Request / Query | Response Summary |
|---|---|---|---|---|
| `GET` | `/api/health` | Public | — | `{"status":"ok"}` |
| `GET` | `/api/health/details` | Public | — | DB status, env, AI provider health/quota, commentary queue metrics, uptime |
| `POST` | `/api/auth/signup` | Public (`15/60s` IP limit) | `{ email, password, name }` | `201 { token, user }` (`role` always `"fan"`) |
| `POST` | `/api/auth/login` | Public (`15/60s` IP limit) | `{ email, password }` | `200 { token, user }` |
| `GET` | `/api/auth/me` | Bearer JWT | — | `200 { user }` |
| `GET` | `/api/matches` | Public | — | `200 { matches: [...] }` |
| `GET` | `/api/matches/:id` | Public | — | `200 { match: {...} }` |
| `GET` | `/api/matches/:id/balls` | Public | `?since=0` | `200 { balls: [...] }` ascending where `seq > since` |
| `GET` | `/api/matches/:id/innings-summaries` | Public | — | `200 { matchId, summaries: [...] }` |
| `POST` | `/api/matches/:id/predictions` | `fan` JWT only | `{ innings, over, bucket }` | `201 { success, prediction, window }` |
| `GET` | `/api/matches/:id/predictions/window` | Optional JWT | — | Active/upcoming prediction window |
| `GET` | `/api/matches/:id/predictions/history` | Bearer JWT | — | Authenticated user's prediction history |
| `GET` | `/api/matches/:id/leaderboard` | Public | — | `200 { matchId, leaderboard: [...] }` |
| `POST` | `/api/matches/:id/chat` | `fan` or `admin` JWT | `{ text }` (`1..300` chars) | `201` accepted, `422` abusive, `429` rate-limited, `503` AI unavailable |
| `GET` | `/api/matches/:id/chat` | Optional JWT | `?limit=50&before=<ISO>` | `200 { matchId, messages: [...] }` (accepted only) |
| `POST` | `/api/matches/:id/ask` | Public (`10/60s`) | `{ question }` | Grounded answer computed from MongoDB |
| `POST` | `/api/matches/:id/simulate` | `admin` JWT only | — | Triggers one delivery on singleton simulator |
| `GET` | `/api/matches/:id/admin/status` | `admin` JWT only | — | Simulator, match, and AI diagnostics |

### WebSocket Protocol & Event Names (Verified from `backend/src/websocket/wsServer.js`)

- **Endpoint:** `wss://krikbuzz-live-w07t.onrender.com/ws?matchId=demo&since=<lastSeq>` (local: `ws://localhost:5000/ws?matchId=demo&since=0`)
- **Inbound client frame:** `{"type":"ping"}` → server responds `{"type":"pong","ts":<epochMs>}`
- **Heartbeat:** Server sends WS control ping every `30s`; client hook sends JSON ping every `25s`. Slow consumers over `1 MB` `bufferedAmount` are terminated.
- **Close codes:** `1000` (normal), `1001` (going away), `1008` (invalid params / unknown match), `1013` (DB / replay unavailable).
- **Emitted server event names (`msg.type`):**
  - `connected` — subscription ack `{ matchId, since, timestamp }`
  - `ball` — flattened delivery payload `{ type: "ball", seq, matchId, ..., replay, emittedAt, match? }`
  - `replay_complete` — `{ matchId, replayedCount, lastSeq }` after synchronous zero-gap drain
  - `commentary_update` — async commentary update tied to original `seq`
  - `innings_summary` — persisted 3-highlight summary for a completed innings
  - `prediction_window` — updated open/locked prediction window
  - `prediction_result` — scored predictions for an over
  - `leaderboard_update` — updated ranked leaderboard rows
  - `chat` — accepted, moderated fan chat message
  - `error` — validation/DB error prior to close

### AI Features, Services & Intent Whitelist (Verified from `backend/src/services/*.js`)

- **Runtime AI features (daily budget keys):** `moderation` (`high`, reserve `55`), `ask` (`high`, limit `20`), `summary` (`normal`, limit `10`), `commentary` (`low`, limit `15`).
- **Ask the Match `SUPPORTED_INTENTS` (`askService.js`):** `current_score`, `top_scorer`, `player_stats`, `runs_and_wickets`, `run_rate`, `overs_completed`, `boundaries`, `recent_deliveries`, `target_and_rrr`, `unsupported`.
- *(Note: The app does not use OpenAI/MCP function-calling tool registries; all stats are computed deterministically in Node.js against MongoDB.)*

---

## AI Integration Status (Groq & Gemini)

Verified directly against source code, local environment variable presence (without reading values), and live production `GET /api/health/details` (`2026-12-25T04:46:00.051Z`):

| Provider | Source Integration | Local `.env` Key Check | Production Status (Render) | Verified Capabilities |
|---|---|---|---|---|
| **Groq** | `groqClient.js` (OpenAI-compatible HTTP, `qwen/qwen3.8-27b`) | `GROQ_API_KEY`: SET, `GROQ_MODEL`: SET, `GROQ_BASE_URL`: SET | **Active & Healthy** (`configured: true`, `limitRequests: 100/day`, `remainingRequests: 99`, `limitTokens: 8000`, `remainingTokens: 7283`, `1/1` success, `lastLatencyMs: 4091ms`) | Live batched commentary (`aiBatches: 1, aiLines: 6`), Ask the Match intent classification (confirmed live in browser: `Groq Classifier`), innings summary, fail-closed moderation |
| **Google Gemini** | `geminiClient.js` (`@google/genai` SDK) + `scripts/verifyGemini.js` | `GEMINI_API_KEY`: SET, `GEMINI_MODEL`: **EMPTY** | **Unconfigured** (`configured: false`, `health: "unconfigured"`) | Code implemented with payload mapping, daily budgets, circuit breaker, key redaction, and `gemini -> groq` failover (verified via mocked unit tests in `multiProvider.test.js`); **not active in production** |
| **Optional Custom Secondary** | `groqClient.js` (`SECONDARY_AI_*` env adapter) | Not set | **Unconfigured** (`configured: false`) | Code implemented & unit-tested; unused in production |

See [AI_USAGE_LOG.md](AI_USAGE_LOG.md) for full details on grounding validators, prompt-injection defense, fallback behavior, and rate-limit budgets.

---

## Prediction Rules & Scoring

- **Over Indexing:** 0-indexed matching `Ball.over` (`over: 0` = 1st over, `over: 19` = 20th over).
- **Buckets (total over runs including wides & no-balls):** `0-5`, `6-10`, `11+`.
- **Scoring:** Exact bucket = **10 pts** · Adjacent bucket = **3 pts** · Non-adjacent miss = **0 pts**.
- **Opening & Locking:** An over is `OPEN` before its first delivery (including extras). As soon as ball 1 commits, it `LOCKS` and the upcoming over opens. After ball 1 of over 19, predictions lock for the rest of the innings.
- **Incomplete Overs:** Early innings end (10 wickets or target chased) scores pending predictions using actual runs recorded.
- **Leaderboard Ranking:** Aggregates scored non-test predictions ordered by `totalPoints DESC`, `correctPredictions DESC`, `totalPredictions ASC`, `userName ASC` (competition ranking `1, 1, 3`).

---

## Testing, Build & Production 50-Client Benchmark

### Commands

```bash
# Backend unit, integration, RBAC, transaction retry, AI failover & local 50-client WS load test
cd backend
npm test

# Frontend production build
cd frontend
npm run build
```

### Local Test & Build Results (Verified 2026-12-25)

- **Backend Test Suite (`npm test`):** `95 / 95` passed across `18` suites (`0` failed, `0` cancelled, `0` skipped, `5.77s`), including `7` new bowling statistics & T20 rule regression tests.
- **Local 50-Client WebSocket Test (inside `websocket.test.js`):** `50 clients × 5 balls (250 deliveries)` → `min=6ms`, `avg=21.33ms`, `p95=34ms`, `max=37ms`, `0` duplicates.
- **Frontend Production Build (`vite v8.4.5`):** `131` modules transformed, built in `461ms`:
  - `dist/index.html`: `2.04 kB │ gzip: 0.86 kB`
  - `dist/assets/index-gSrt7-uT.css`: `60.33 kB │ gzip: 11.08 kB`
  - `dist/assets/index-Cyx5C_HV.js`: `471.68 kB │ gzip: 136.80 kB`

### Production 50-Client WebSocket Benchmark — 60 Consecutive Balls (3,000 Expected)

Executed on **`2026-12-25T05:07:41.368Z`** against live Render WebSocket (`wss://krikbuzz-live-w07t.onrender.com/ws?matchId=demo&since=7151`). All `50 / 50` clients connected and emitted `replay_complete` in `3340ms`. Clock offset stayed stable throughout the 5-minute run (`initial: -1990.0ms`, `end: -1987.5ms`, drift `2.5ms`; `16` ping RTT samples: `min=281ms`, `p50=283ms`, `avg=441.56ms`, `max=2150ms`).

#### Delivery Totals
- **Measured Range:** `60` consecutive deliveries (`seq 7152–7211`)
- **Expected Deliveries:** `3000`
- **Received Deliveries:** `2977`
- **Missed Events:** `23` (`1` client disconnected mid-run; `disconnectEvents: 2` total)
- **Duplicate Events:** `0`
- **Out-of-Order Events:** `0`
- **Client Errors:** `0`
- **Average Payload Size:** `2937.8 bytes` per `ball` frame (includes full `match` snapshot)
- **Reconnect Replay (`since=7201`):** `52 / 52` balls (`seq 7202–7253`) in `5868ms`, strictly increasing, `replay_complete: true`

#### Separated Pipeline Latency Breakdown

| Stage | Min | Avg | P50 | P95 | P99 | Max | `> 1000 ms` |
|---|---|---|---|---|---|---|---|
| **Simulation Scheduling Interval** (`ball[n].timestamp - ball[n-1].timestamp`) | `2986 ms` | `3000.15 ms` | `3000 ms` | `3005 ms` | `3013 ms` | `3013 ms` | *(jitter max: `13 ms`)* |
| **MongoDB Transaction & Commit** (`emittedAt - ball.timestamp`) | `702 ms` | `705.23 ms` | `705 ms` | `707 ms` | `717 ms` | `717 ms` | `0 / 60` |
| **WS Delivery Latency** (calibrated one-way, post-commit) | `134 ms` | `41220.41 ms` | `232 ms` | `131090 ms` | `139590 ms` | `149191 ms` | **`1327 / 2977`** |
| **Total Pipeline** (`ball.timestamp` → client) | `836 ms` | `41925.64 ms` | `936 ms` | `131796 ms` | `140293 ms` | `149896 ms` | **`1328 / 2977`** |
| **Fan-Out Spread** (1st → Nth client) | `0 ms` | `4396.08 ms` | `13 ms` | `10720 ms` | `136445 ms` | `144746 ms` | `1142 / 2977` |

#### Root-Cause Diagnosis (Verified via Single-Client + HTTP Control Probe)
- **NOT the cause:**
  - *Simulator scheduling:* Exact `3000.15ms` average (`±14ms` max jitter across all 60 balls — even during the 149-second client stall!).
  - *MongoDB transaction retries / lock contention:* Tightly flat `702–717ms` on every single ball (`0` retries).
  - *Clock drift:* Only `2.5ms` drift across the entire 5-minute test.
  - *AI commentary queue blocking:* Runs asynchronously post-commit (`handleBallCreated` broadcasts synchronously before AI/prediction listeners).
- **Primary root cause of `> 1s` spikes (FAIL):** **Network / Cloudflare `DEL` → Render US origin transport stalls.** A control probe with **only 1 WebSocket client** and parallel `GET /api/health` requests (which return 15 bytes `{"status":"ok"}` with zero DB/WS/AI) recorded `GET /api/health` latencies of **`4005ms`**, **`1057ms`**, `299ms`, `297ms`, **`3743ms`**, and `705ms` — proving multi-second stalls occur on the hosting/network path itself. In the 60-ball run, balls `seq 7157–7158` flushed together (`5.6s / 2.6s`) and balls `seq 7187–7211` buffered behind a ~`149s` transport stall before flushing in a burst across all `49` remaining clients while the server kept ticking every `3000ms`.
- **Secondary factor (`~705ms` baseline DB RTT):** Every MongoDB transaction takes `~705ms` due to cross-region Render ↔ Atlas round-trips, consuming ~70% of a 1-second *start-to-client* budget before `ws.send()` runs. On healthy balls, post-commit WS delivery alone is `~134–160ms` (with `19–21ms` fan-out spread).
- **Lightweight instrumentation & commentary fix (deployed in `357a58f`):** `cricketSimulator.js` (`getTimingStats()`), `wsServer.js` (`getBroadcastStats()`, `peakBufferedBytes`, `disconnectReasons`), `healthController.js` (`performance` object on `/api/health/details`), and `commentaryService.js` (rejects ambiguous wicket phrases like `"without scoring"`, `"for zero"`, `"scoreless"`).

#### Post-Deploy 60-Ball Benchmark — Run 2 (With Server Telemetry & Auto-Reconnect)

Executed on **`2026-12-25T05:18:52.080Z`** (`seq 7417–7476`, `50/50` clients ready in `4150ms`, clock drift `6ms`: `-1973.0ms` → `-1967.0ms`, ping RTT `min=276ms`, `p50=278ms`, `avg=293.75ms`, `max=361ms`):

- **Deliveries:** `3000 / 3000` live received (`0` missed, `0` duplicates, `0` out-of-order, `0` disconnects, `0` client errors)
- **WS Latency (calibrated one-way):** `min=123ms`, `p50=140ms`, `avg=259.99ms`, `p95=252ms`, `p99=4458ms`, `max=9036ms`, **`101 / 3000` > `1000ms`** (spike on `seq 7431`)
- **Total Pipeline (`txStart` → client):** `min=830ms`, `p50=850ms`, `avg=968.28ms`, `p95=964ms`, `p99=5172ms`, `max=9750ms`, `107 / 3000` > `1000ms`
- **Fan-Out Spread:** `min=0ms`, `p50=5ms`, `avg=12.64ms`, `p95=20ms`, `p99=94ms`, `max=4605ms`, `3 / 3000` > `1000ms`
- **Server-Side Telemetry During Run (`/api/health/details`):**
  - `eventLoopDelayMs`: `mean=20.28ms`, `p95=20.40ms`, `p99=21.35ms`, `max=300.68ms` (unchanged from pre-benchmark startup peak)
  - `memoryMb`: `rss=117.2 MB` (peak `117.8 MB`), `heapUsed=31.4 MB`, `heapTotal=38.2 MB`
  - `simulator.tickIntervalMs`: `min=2999ms`, `avg=3000.18ms`, `p95=3001ms`, `max=3004ms`
  - `simulator.txDurationMs` (4 Atlas RTs): **`min=939.89ms`, `avg=946.78ms`, `p95=954.23ms`, `max=1100.99ms`** (`retriedCount: 0`)
  - `simulator.eventBusEmitMs`: `avg=3.01ms`, `max=52.93ms`
  - `websocket.broadcastMs` (52 clients): `avg=2.75ms`, `max=52.67ms`
  - `websocket.peakBufferedBytes`: **`0`** · `slowClientTerminations`: `0` · all `disconnectReasons`: `0`
- **Forced-Disconnect Recovery Test:** Client received `7493` → terminated → offline `12s` → reconnected (`since=7493`) → replayed `[7494, 7495, 7496, 7497]` → `replay_complete: true` → resumed live `[7498]` (`strictlyConsecutive: true`, `duplicates: 0`).
- **Region Diagnosis:** Atlas `cluster0.rchqxt8.mongodb.net` (`159.41.174.253`) resolves to **Mumbai, India (`AS8011 MongoDB, Inc.`)** (`33–47ms` TCP RTT locally). Render's `946.78ms` − `708.28ms` = **`238.5ms` per MongoDB round-trip**, consistent with a US/Oregon Render region communicating across continents to Mumbai Atlas. Exact Render region is hidden behind Cloudflare (`cf-ray: DEL`) and should be confirmed in the Render Dashboard.
- **Multi-Location Client Testing:** **NOT VERIFIED** from this single workspace machine.

*(Historical shorter runs kept for transparency: `2026-12-24` across `seq 6422–6424` recorded `150/150`, `avg ≈ 198ms`, `max ≈ 491ms`, `0` >1s; `2026-12-25` 3-ball run across `seq 6916–6918` recorded `150/150`, `50/150` >1s due to a `3.76–4.07s` spike on `seq 6918`.)*

### Authenticated Production Flow Verification (2026-12-25)

Tested live against `https://krikbuzz-live-w07t.onrender.com` using a dedicated test `fan` account (`reviewer.fan.1798175433265@example.com`, password generated in memory and never committed):

| Check | Result | Observed Output |
|---|---|---|
| `POST /api/auth/signup` (injected `role: "admin"`) | **PASS** | `201` — server forced `role: "fan"`, issued JWT |
| `POST /api/auth/login` & `GET /api/auth/me` | **PASS** | `200` — verified JWT and account identity |
| RBAC: fan → `POST /api/matches/demo/simulate` | **PASS** | `403 FORBIDDEN` |
| RBAC: fan → `GET /api/matches/demo/admin/status` | **PASS** | `403 FORBIDDEN` |
| `POST /api/matches/demo/chat` (clean message) | **PASS** | `201` — accepted (passed Layer 1 + Groq Layer 2 moderation) |
| `POST /api/matches/demo/chat` (abusive test word) | **PASS** | `422 MODERATION_REJECTED` (`"Contains abusive language."`); absent from chat history |
| `POST /api/matches/demo/ask` (`"Who is the top scorer?"`) | **PASS** | `200` — `intent: top_scorer`, exact MongoDB-computed answer |
| Prediction submit → auto-score → leaderboard | **PASS** | `201` (`cycle-30-inn-1`, over `9`, bucket `6-10`) → auto-scored `actualRuns: 2` (`0-5`), `points: 3` → leaderboard ranked `#2` (`4` players) |
| Live AI commentary & innings summaries | **PASS** | Confirmed genuine Groq-generated ball commentary (`seq 6798–6803`, `provider: "groq"`) and summaries (`cycle-29-inn-1`, `cycle-28-inn-1`). Note: `cachedTemplates` was `0` after the first batch because strict template extraction skipped those 6 phrasings; remaining deliveries fell back cleanly (`fallback`) while throttled (`96 min` interval). |

---

## Clean-Browser Production Verification

Read-only verification completed on **`2026-12-25`** against `https://krikbuzz-live-gray.vercel.app` (no login, signup, form submission, or data modification performed):

| Check | Result | Observed Details |
|---|---|---|
| Home page load (`/`), branding, disclaimers | PASS | HTTP `200`, title `"Krikbuzz Live — Real-Time AI Cricket Platform"`, multiple simulated demo disclaimers, live preview (`Australia 19/1, 2.0 ov, #6872`) and System Health (`Online`, `KrikbuzzLiveDB`, `production`) |
| Live Match dashboard (`/matches/demo`) & sticky scoreboard | PASS | Score, batters, CRR/RRR, target, opponent summary, cycle ID, and recent deliveries rendered cleanly |
| Initial connection & real-time updates | PASS (transient fallback observed) | Initial entry briefly showed `Cached (Offline)` and Quick Prediction displayed `"timeout of 10000ms exceeded"` before recovering to `Connected`. Over a `6.5s` window, live score updated automatically (`Australia 55/3 (7.1)` → `58/3 (8.1)` and onward to `143/6 (17.3)`) |
| Collapsible left sidebar & 6 sections | PASS | Desktop `200px ↔ 64px` collapse/expand worked; `Live Match`, `Full Scorecard`, `Over Predictions`, `Leaderboard` (`3` players), `Prediction History`, and `AI Innings Summary` (`Innings 1 — India 178/6`) all switched cleanly |
| Right-side Live Fan Chat panel | PASS | Opened cleanly, showed `Live` status, `6` existing fan messages, rate-limit notice, and sign-in prompt |
| Floating `Ask AI` drawer | PASS | Question `"What is the current score?"` returned grounded MongoDB answer labeled `Intent: current_score \| Groq Classifier` |
| Global Day/Night theme toggle & persistence | PASS | Light ↔ Dark toggled `data-theme`, `.dark` class, and `theme-color` meta; Dark preference persisted across full `page.reload()` |
| Console errors & same-origin network | PASS | `0` JS runtime console errors; `14/14` tracked same-origin requests returned HTTP `200` (cross-origin API requests are not exposed by the browser inspector helper) |
| Mobile responsive layout (`390x844`) | PASS | 6-item bottom navigation bar rendered at bottom with zero page-level horizontal overflow |
| Auth SPA routes (`/login`, `/register`) | PASS | Both returned HTTP `200` and rendered cleanly |
| PWA manifest & service worker | PASS | `<link rel="manifest" href="/manifest.webmanifest">` present; `/manifest.webmanifest` and `/sw.js` (`krikbuzz-shell-v2`) both returned HTTP `200` |

---

## Hosting Limitations & Availability (Through 31 January 2027)

- **Hosting Stack:**
  - **Frontend (Vercel):** Static SPA CDN (`frontend/vercel.json` handles SPA rewrites and sets `Cache-Control: no-cache, no-store, must-revalidate` on `/sw.js`).
  - **Backend (Render):** Single Node.js HTTP + WebSocket instance (`build: npm install`, `start: npm start`, health check: `/api/health`). Must run **one instance only** so exactly one simulator loop writes to Atlas.
  - **Database (MongoDB Atlas):** `KrikbuzzLiveDB` replica set.
- **No Guaranteed Uptime Claimed:** Free/shared hosting tiers do **not** provide a verified 24/7 SLA. Specifically:
  - Render free-tier web services may spin down after inactivity (`~30–60s` cold start) and periodically restart (which resets in-memory rate limiters, AI daily budget counters, and commentary cache).
  - Intermittent CPU/network stalls can cause occasional request timeouts (`10s` client timeout observed briefly on cold entry) or WebSocket spikes above `1s` (observed on `seq 6918`).
  - Live AI runtime currently relies on Groq's `100 req/day` limit (`GEMINI_MODEL` unconfigured on Render).
- **Availability Requirement Until 31 January 2027:** Keep the Vercel deployment, Render service, MongoDB Atlas cluster, and active API keys provisioned and unpaused through **31 January 2027** (and consider upgrading Render or avoiding inactivity if reviewers require instant cold-start-free responses).

---

## Final Submission Audit

### Repository Timeline (from `git log`)

- **Repository Creation (Initial Commit):** `2026-12-22 23:00:12 +0530` — `aea1f0f` (`Initial commit - Krikbuzz Live MERN application`)
- **Commit 2:** `2026-12-23 00:11:11 +0530` — `fd3fc1a` (`Fix production simulator transaction handling`)
- **Commit 3:** `2026-12-24 21:43:43 +0530` — `f58a6ef` (`Redesign live dashboard and add global day night theme`)
- **Note:** This documentation update commit is added on top of `f58a6ef`.

### Secret & Credential Audit Results

- **Full Git History Scan (`git log -p --all`):** **CLEAN (`0` hits)** across MongoDB URI credentials, Groq keys (`gsk_*`), Gemini/Google keys (`AIza*`), OpenAI keys (`sk-*`), PEM private keys, JWT tokens, AWS keys, and GitHub tokens.
- **Tracked Real `.env` Files:** **NONE** (only `.env.example` placeholder files are tracked).
- **Local Untracked `backend/.env` Hygiene Note:** Contains `JWT_EXPIRES_IN` twice (harmless duplicate key; no values exposed) and `GEMINI_MODEL` is empty.
- **Credential Rotation Verification:** **NOT VERIFIED** — A clean Git history scan alone does **not** prove that any previously exposed credential (e.g., keys ever pasted into chats, terminals, or screenshots) has been rotated. The repository owner must manually rotate/confirm active credentials in **MongoDB Atlas**, **Groq Console**, **Google AI Studio**, **Render**, and **Vercel** dashboards (including rotating `JWT_SECRET` if ever exposed).

### Known Technical Limitations

- In-app wicket alerts are foreground-only toasts (background Web Push with VAPID/subscriptions is not implemented).
- JWT is stored in `localStorage` rather than `HttpOnly` cookies (relies on React XSS escaping).
- No refresh tokens or Redis token blocklist (tokens expire after `24h`; deleted users are rejected immediately via DB lookup).
- In-memory rate limiters, `EventEmitter` bus, and AI quota counters require single-instance deployment and reset on restart.
- Service worker caches Vite-hashed JS/CSS on first online visit rather than precaching at install time.
- No external real-world cricket feed — simulated demo data only.

---

## Documentation Links

- **[ARCHITECTURE.md](ARCHITECTURE.md)** — Detailed system architecture diagram, actual Mongoose schemas and indexes, WebSocket replay flow, prediction/moderation/AI pipelines, and engineering trade-offs.
- **[AI_USAGE_LOG.md](AI_USAGE_LOG.md)** — Honest log of development assistance tools, runtime AI providers, grounding validators, fallback strategies, quota budgets, and observed usage.
