# Krikbuzz Live

Real-time cricket match centre built with **Node.js + TypeScript**, **Express**, native **WebSockets (`ws`)**, **React + Vite + Tailwind CSS**, **Supabase Postgres**, **Groq + Gemini fallback**, and optional **Redis pub/sub** for horizontal scaling.

**Live URL:** https://krikbuzz-live-mchq.onrender.com/

## Features Implemented
- **M1 — Auth & Roles**: Signup / login with `bcryptjs` password hashing and JWT Bearer tokens (`POST /api/auth/signup`, `POST /api/auth/login`). Server-side role enforcement (`fan` vs `admin`); client-supplied roles are ignored.
- **M2 — Live Feed & Scorecard**: Always-live looping `demo` match (every 2.5s) with strictly increasing `seq` across cycles, accurate runs/wickets/legal overs/CRR calculation, and automatic pruning of old demo cycles.
- **M3 — Realtime WebSocket & Replay**: `/ws?matchId=demo&since=<seq>` replays every missed ball in order before delivering live balls, buffering concurrent live events and deduplicating by `lastSentSeq`.
- **M4 — Predictions & Leaderboard**: One prediction per user per `cycle + innings + over` (`0-5`, `6-10`, `11+`), locked on the server once the over starts, scored automatically after each over (`10` exact, `3` adjacent), live leaderboard broadcast over WebSocket.
- **M5 — Fan Chat**: Realtime match chat with a `5 messages / 10 seconds` sliding-window rate limit (`HTTP 429`) and dual-layer moderation (local guardrail + Groq LLM returning `HTTP 422`).
- **M6 — Grounded AI**:
  - Non-blocking **batched AI commentary** (Groq primary → Gemini fallback, cached, bounded queue).
  - **Ask the match** (`POST /api/matches/:id/ask`): LLM only parses intent; **all numbers come from stored match balls**. Out-of-scope questions are strictly refused (`refused: true`).
- **M7 — Product Quality**: Mobile-first tabbed UI (`Feed | Predict | Ranks | Chat | Ask AI`), loading/empty/error states, ARIA live regions, and safe error handling.
- **Good-to-have & Bonus**:
  - **G1**: Redis pub/sub WebSocket adapter (`server/src/ws/redisAdapter.ts`) when `REDIS_URL` is configured.
  - **G2**: AI innings summary with 3 grounded highlights (`GET /api/matches/:id/summary` + live WS event).
  - **Bonus**: PWA (`manifest.webmanifest` + `sw.js`) with offline scorecard cache, wicket browser notifications toggle, and Voice input (`Mic`) for Ask the match.

## API Contract (`SPEC.md`)
| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` |
| `POST` | `/api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET` | `/api/matches` | Public | Lists matches + live scoreboard |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | All balls with `seq > since` in order |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Replays missed balls, then streams live `{ type: "ball", seq, ball, scoreboard }` |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET` | `/api/matches/:id/leaderboard` | Public | Ranked fan scores |
| `GET` / `POST` | `/api/matches/:id/chat` | Public / Bearer | `{ text }` — 5 msgs / 10s (`429`), moderated (`422`) |
| `POST` | `/api/matches/:id/ask` | Public | `{ question }` → `{ answer, intent, refused }` |
| `GET` | `/api/matches/:id/summary` | Public | Latest innings summary + 3 highlights |
| `POST` | `/api/matches/:id/simulate` | Admin | Manually advances demo match by `count` (1–30) balls |

## Reliability
- **WebSocket replay vs live-only**: Connecting without `since` streams live balls only. Connecting with `since=<seq>` replays missed balls in order from a pre-serialized 120-ball ring buffer (DB fallback if older), then flushes buffered live balls without duplicates.
- **Heartbeat & backpressure**: 30s ping/pong terminates dead sockets; slow consumers with `bufferedAmount > 1 MB` or excessive replay buffers are dropped and cleaned up on `close`/`error`.
- **Simulator watchdog & DB resilience**: Global `unhandledRejection`/`uncaughtException` handlers, Postgres pool timeouts (`5s` connect, `10s` statement) with background error handler, 1 transient retry on ball writes, non-overlapping simulator ticks that skip failures without resetting `seq`, and a watchdog that restarts the loop if idle for 15s.
- **Bounded memory & batch pruning**: Rate-limit map (5,000 keys max with expiry), replay buffer (120 frames/match), commentary queue (25 items), LLM cache (500 entries, 10m TTL), and old demo cycles pruned in 200-row batches.
- **LLM fault isolation**: 5s timeout, 1 retry, 60s circuit breaker after 3 failures, Groq → Gemini fallback, template fallbacks for commentary and Ask, Hinglish + English local moderation wordlist. Missing LLM keys never crash startup.
- **Safe API errors & health**: `/api/health` never touches Postgres; Express returns clean JSON errors without stack traces.

## Walkthrough Notes
1. **How a reconnecting fan gets missed balls without gaps or duplicates**:
   The client tracks `lastSeqRef` and reconnects to `/ws?matchId=demo&since=<lastSeq>`. The server (`server/src/ws/hub.ts`) keeps `client.ready = false` while streaming all stored balls with `seq > since` in ascending order. Any live balls broadcast during replay are pushed into a per-client buffer. Once replay finishes, the server flushes only buffered balls with `seq > client.lastSentSeq` and flips `client.ready = true`.
2. **How we stop the AI from inventing stats**:
   In `server/src/ai/ask.ts`, hard refusal regexes block out-of-scope questions (`career`, `history`, `weather`, `future`, etc.) before any LLM call. The LLM is only allowed to classify the question into a fixed enum of intents (`top_scorer`, `top_bowler`, `score`, `run_rate`, `wickets`, `boundaries`, `extras`, `last_ball`, `unsupported`). Every number in the response is computed deterministically from stored match deliveries.
3. **What breaks first at 100,000 concurrent fans**:
   - **Single Node.js process / WebSocket fan-out**: One event loop serializing JSON and writing to 100k sockets saturates CPU, memory, and file descriptor limits. Fix: horizontal WS gateway tier behind a load balancer using the Redis pub/sub adapter (or NATS/Kafka fan-out).
   - **Database read storm on reconnect**: If a spike of fans reconnect simultaneously with `since=<seq>`, `SELECT * FROM balls WHERE seq > $2` hits Postgres hard. Fix: serve recent ball windows from Redis sorted sets / CDN cache and coalesce reads.
   - **In-memory rate limiting & summaries**: Move sliding-window rate limiters to Redis and persist `innings_summaries` lookups cleanly.
   - **External LLM rate limits**: Already mitigated with batching, caching, timeout aborts, and deterministic fallbacks.

## Local Setup & Commands
```bash
npm ci
cp .env.example .env
npm run build
npm start
```

See [`.env.example`](.env.example) for all environment variables (`PORT`, `NODE_ENV`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `DATABASE_URL`, `ADMIN_EMAIL`, `GROQ_API_KEY`, `GEMINI_API_KEY`, optional `REDIS_URL`).

## Test Logins & Roles
- **Fan account**: Sign up with any email via `/signup` or `POST /api/auth/signup` (`{ email, password, name }`). Client-supplied `role` values are ignored — new users are always assigned `fan`.
- **Admin account**: Sign up with the exact email configured in the server's `ADMIN_EMAIL` environment variable. Only `admin` users can call `POST /api/matches/:id/simulate`.

## Documentation & AI Usage Log
- Architecture diagram, data model, and trade-offs: [`ARCHITECTURE.md`](ARCHITECTURE.md)
- AI contributions, issues caught, and fixes made during development: [`AI_LOG.md`](AI_LOG.md)
- Original competition specification: [`SPEC.md`](SPEC.md)

Verify & load test:
```bash
npm run typecheck
npm test
npx tsx scripts/load-test.ts wss://krikbuzz-live-mchq.onrender.com demo 50 12000
```

## Assumptions (where `SPEC.md` is open-ended)
1. **Demo match format**: `demo` is a looping 5-over-per-innings T5 (`IND vs AUS — Demo T5`) so innings summaries, prediction scoring, and cycle resets occur quickly during evaluation.
2. **Monotonic `seq`**: `matches.next_seq` only ever increases across demo cycles. Old demo cycles are pruned from `balls` without resetting `seq`.
3. **Admin assignment**: `POST /api/auth/signup` always creates a `fan` user and ignores any client-supplied `role`. `admin` is granted only when email matches `ADMIN_EMAIL`.
4. **Password policy**: Minimum 6 characters, hashed with `bcryptjs` (10 salt rounds).
5. **Local dev DB fallback**: Without `DATABASE_URL` in non-production, in-memory stores are used so unit tests run standalone. Production uses Supabase Postgres.
6. **Single-server deployment**: Express serves the compiled React client from `client/dist` alongside `/api/*` and `/ws`.
