# Krikbuzz Live — Architecture

## Overview

Krikbuzz Live is a real-time, mobile-first cricket match centre built as a monorepo with a **React + Vite** frontend (`client/`) and a **Node.js + Express + WebSocket** backend (`server/`) backed by **SQLite** (`node:sqlite` in WAL mode) and optional **Redis** pub/sub.

```mermaid
flowchart LR
  Browser["React SPA (client/)"] -->|HTTP /api/*| Express["Express 4 API (server/app.js)"]
  Browser <-->|WS /ws?matchId&since| WSHub["WebSocket Hub (server/ws/hub.js)"]
  Express --> SQLite["SQLite WAL (server/db/index.js)"]
  Simulator["Match Simulator (server/services/simulator.js)"] --> SQLite
  Simulator --> PubSub["PubSub (Memory or Redis)"]
  Express --> PubSub
  PubSub --> WSHub
  Simulator -.->|Async non-blocking| AI["AI Service (server/services/ai.js)"]
  Express -->|Grounded Q&A & Moderation| AI
```

---

## Project Structure

- **`package.json`**: Root workspace scripts (`dev` via `concurrently`, `build`, `start`, `test`).
- **`client/`**: React 18 + Vite 6 single-page application (with PWA manifest and service worker in `client/dist/`).
- **`server/`**: Express HTTP API, WebSocket hub, SQLite persistence, match simulator, and AI integration.

---

## Backend (`server/`)

### Entry & App Wiring
- **`server/index.js`**: Boots `createApp()`, starts the HTTP/WS server on `PORT` (default `4000`), and launches continuous demo match loops for `demo` and `mi-vs-csk`.
- **`server/app.js`**: Configures CORS, JSON parsing (`256kb`), API routers, production static serving of `client/dist/`, and a global 500 error handler.
- **`server/config.js`**: Loads environment variables from `.env` (`PORT`, `JWT_SECRET`, `DB_PATH`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `REDIS_URL`, `SIMULATOR_INTERVAL_MS`).

### Data Layer (`server/db/`)
- **`server/db/index.js`**: Initializes `DatabaseSync` (`node:sqlite`) with `WAL` journal mode, `foreign_keys = ON`, and `busy_timeout = 5000`.
  - `users`: `id`, `email`, `password_hash`, `name`, `role` (`fan` | `admin`), `created_at`
  - `matches`: match metadata, `status`, `current_innings`, `overs_limit`, `target`, `cycle`
  - `balls`: ball-by-ball deliveries with `UNIQUE(match_id, seq)`, runs, extras (`wd`, `nb`, `b`, `lb`), wickets, and commentary
  - `predictions`: fan over-run bucket predictions (`0-5`, `6-10`, `11+`) with `UNIQUE(match_id, user_id, innings, over_num)`
  - `chat_messages`: persisted fan chat messages per match
  - `innings_summaries`: cached 3-highlight innings summaries (`UNIQUE(match_id, innings)`)
- **`server/db/seed.js`**: Seeds default admin (`admin@krikbuzz.live`), demo fan (`fan@krikbuzz.live`), and two live matches (`demo`, `mi-vs-csk`).

### Middleware (`server/middleware/`)
- **`auth.js`**: JWT verification (`Bearer <token>`) with database user lookup in `requireAuth` / `optionalAuth` and role enforcement in `requireAdmin`.
- **`rateLimit.js`**: In-memory sliding-window rate limiter for fan chat (`5` messages per `10s` per user and match, returning HTTP `429` with `Retry-After`).

### API Routes (`server/routes/`)
- **`health.js`**: `GET /api/health` → `{ status: "ok" }`.
- **`auth.js`**: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`.
- **`matches.js`**: `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/balls?since=<seq>`, `POST /api/matches/:id/simulate` (admin only).
- **`predictions.js`**: `POST /api/matches/:id/predictions`, `GET /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard`.
- **`chat.js`**: `GET /api/matches/:id/chat`, `POST /api/matches/:id/chat` (rate-limited + AI-moderated).
- **`ask.js`**: `POST /api/matches/:id/ask` (grounded match Q&A).

### Services & Realtime (`server/services/`, `server/ws/`)
- **`scorecard.js`**: Pure computation (`computeScorecard`, `computeInningsStats`) deriving totals, legal balls, overs, run rates, extras, batting/bowling tables, fall of wickets, and chase targets from `balls`.
- **`simulator.js`**: Generates weighted ball outcomes, rotates strike, transitions innings, resets completed demo loops, broadcasts `ball` events immediately, scores over predictions, and triggers async commentary/innings summaries.
- **`predictions.js`**: Locks overs once the first ball is bowled (`isOverLocked`), scores completed overs (`10` exact, `3` adjacent, `0` otherwise), and aggregates the match leaderboard.
- **`ai.js`**: Provides deterministic commentary, profanity/abuse moderation, grounded Q&A, and innings summaries by default, and upgrades to Gemini, Groq, or OpenRouter when an API key is configured.
- **`pubsub.js`**: Abstracts event distribution over an in-memory `EventEmitter` (single instance) or `ioredis` pub/sub (`REDIS_URL` for multi-instance scaling).
- **`ws/hub.js`**: Handles `/ws?matchId=<id>&since=<seq>` upgrades, replays missed balls from SQLite in strict `seq` order while buffering live pub/sub events in `pendingLive`, deduplicates by `lastSentSeq`, and fans out `ball`, `commentary`, `chat`, `prediction_scored`, and `innings_summary` events.

---

## Frontend (`client/`)

- **`client/vite.config.js`**: Vite dev server on port `5173` proxying `/api` and `/ws` to `http://localhost:4000` with graceful `503` error handling if the backend is unavailable.
- **`client/src/utils/api.js`**: `apiRequest` wrapper with `Bearer` token injection, automatic retries for transient `GET` failures, and `localStorage` offline scorecard snapshots.
- **`client/src/utils/ws.js`**: Reconnecting WebSocket client (`createMatchSocket`) tracking `lastSeq` via `getLastSeq()`.
- **`client/src/App.jsx`**: Coordinates match state, live WebSocket updates, offline fallback, browser wicket notifications, and responsive mobile tabs (`Live`, `Predict`, `Chat`, `Ask AI`).
- **`client/src/components/`**:
  - `Header.jsx`: Match switcher, WebSocket status, auth trigger, wicket notifications toggle, Ask AI modal trigger, and admin ball-simulation control.
  - `Scoreboard.jsx`: Live score, chase equation, recent balls strip, batting/bowling tables, fall of wickets, and innings summaries.
  - `CommentaryFeed.jsx`: Real-time ball-by-ball commentary stream.
  - `PredictionsPanel.jsx`: Over bucket selector (`0-5`, `6-10`, `11+`), personal prediction history, and live leaderboard.
  - `ChatPanel.jsx`: AI-moderated live fan chat.
  - `AskMatchPanel.jsx`: Grounded match Q&A with quick prompts and optional `SpeechRecognition` voice input.
  - `AuthModal.jsx`: Sign-in / sign-up modal with one-click demo fan and admin login buttons.
