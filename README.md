# Krikbuzz Live

A real-time, mobile-first cricket match centre with AI commentary, over predictions, fan chat, and grounded match Q&A.

## Features

- **Auth & Roles (M1)**: JWT authentication with server-enforced `fan` and `admin` roles (`POST /api/auth/signup`, `POST /api/auth/login`).
- **Live Feed & Scorecard (M2)**: Every delivery is persisted with a monotonic `seq` in SQLite (WAL mode). Legal balls vs extras (`wd`, `nb`, `b`, `lb`) are tracked accurately for overs, run rate, batting, and bowling tables.
- **Realtime WebSocket Hub (M3)**: `/ws?matchId=<id>&since=<seq>` fans out every ball in `<50ms`. Reconnecting clients send `since=<lastSeq>` and receive every missed ball in strict ascending order before live events flush.
- **Over Predictions & Leaderboard (M4)**: Predict `0-5`, `6-10`, or `11+` before an over starts. Locked as soon as the first ball of that over is bowled; one prediction per fan per over; scored `10` (exact) / `3` (adjacent) / `0` on over completion.
- **AI-Moderated Fan Chat (M5)**: Realtime chat broadcast over WebSocket, sliding-window rate limit (`5` messages per `10` seconds → HTTP `429`), and abuse moderation (HTTP `422`).
- **Grounded AI (M6)**:
  - Non-blocking one-line ball commentary generated from ball data only.
  - **Ask the Match** (`POST /api/matches/:id/ask`) grounded strictly in computed match facts, refusing out-of-scope questions.
- **Scale & Extras (G1, G2, Bonus)**:
  - Optional Redis pub/sub (`REDIS_URL`) for multi-instance WebSocket scaling.
  - AI innings summary with 3 highlights when an innings concludes.
  - PWA offline scorecard cache (`sw.js` + `manifest.webmanifest`), Wicket browser notifications, and Voice Ask the Match (`SpeechRecognition`).

## Quick Start

```bash
# 1. Install dependencies
npm install
npm --prefix server install
npm --prefix client install

# 2. Build the frontend
npm run build

# 3. Start the server (serves API, WebSocket hub, demo simulator, and built UI on port 4000)
npm start
```

For development with hot reload:
```bash
npm run dev
```

Run unit and contract tests (includes 50-client WebSocket fan-out & reconnect replay):
```bash
npm test
```

## API Contract

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` → `{ token, user }`
- `POST /api/auth/login` `{ email, password }` → `{ token, user }`
- `GET /api/matches`
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls: [...] }`
- `WS /ws?matchId=<id>&since=<seq>` → JSON messages `{ type: "ball", seq, ball, scorecard }`
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`)
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` `{ text }`
- `POST /api/matches/:id/ask` `{ question }` → `{ answer }`
- `POST /api/matches/:id/simulate` (Admin only)

## Walkthrough Notes

1. **How a reconnecting fan gets missed balls**: The client tracks `lastSeq` and connects to `/ws?matchId=<id>&since=<lastSeq>`. On connection, the server queries `balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC`, streams those missed balls first while buffering any incoming live pub/sub events in `pendingLive`, and then flushes `pendingLive` deduplicated by `seq > lastSentSeq`.
2. **How we stop the AI from inventing stats**: `askMatch` computes exact structured facts from SQLite (`computeScorecard`), passes only that JSON payload to the LLM with strict refusal instructions, and uses a deterministic fact-lookup + out-of-scope guard when no LLM key is configured.
3. **What breaks first at 100,000 fans**: A single Node.js process and single-writer SQLite file will hit event-loop/socket memory limits and write contention first. Scaling to 100k fans requires horizontal WebSocket edge nodes behind a load balancer connected via Redis Pub/Sub (already wired via `REDIS_URL`), moving match state to Postgres + Redis read-through cache, and offloading commentary/Q&A to async worker queues.
