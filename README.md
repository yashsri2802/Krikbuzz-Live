<div align="center">

# Krikbuzz Live

**A real-time cricket match centre engineered for sub-second updates, lossless reconnect replay, and grounded AI.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-krikbuzz--live.onrender.com-10b981?style=for-the-badge)](https://krikbuzz-live-mchq.onrender.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-Express%20+%20ws-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-Vite%20+%20Tailwind-0ea5e9?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Tests](https://img.shields.io/badge/Vitest-19%2F19%20Passing-22c55e?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)

[**Watch Live Match →**](https://krikbuzz-live-mchq.onrender.com/match/demo) · [**Architecture**](ARCHITECTURE.md) · [**AI Usage Log**](AI_LOG.md) · [**Specification**](SPEC.md)

</div>

---

## Highlights

- **Sub-second WebSocket Fan-Out** — 50 concurrent clients verified on the live deployment with `0` socket errors, single `JSON.stringify` per delivery, and synchronous socket broadcast (`15–25 ms` steady-state spread).
- **Zero-Gap Reconnect Replay** — Monotonic `seq` across looping demo cycles backed by a pre-serialized 120-ball in-memory ring buffer (with Postgres fallback) so dropped connections recover every missed ball in order with no duplicates.
- **Grounded AI (Zero Hallucinations)** — *Ask the match* uses Groq (with Gemini fallback) only to classify intent; every statistic is computed deterministically from stored match deliveries, and out-of-scope questions are strictly refused.
- **Dual-Theme Mobile-First UI** — Dedicated dark and light palettes (cricket-ground emerald accent), lazy-loaded routes (`/` · `/login` · `/signup` · `/match/demo`), bottom tab bar on mobile, and two-column layout on desktop.
- **Offline & Voice Ready** — Installable PWA with cached offline scorecard, wicket alert toggle, and Web Speech API voice input for *Ask the match*.

---

## Feature Status (vs `SPEC.md`)

| Req | Feature | Status | Details |
|---|---|---|---|
| **M1** | Auth & Roles | ✅ Done | Signup/login with `bcryptjs` + JWT Bearer tokens; `fan` / `admin` enforced server-side |
| **M2** | Live Feed & Scorecard | ✅ Done | Looping `demo` match (2.5s tick), monotonic `seq`, accurate runs, wickets, legal-ball overs & CRR |
| **M3** | Realtime & Replay | ✅ Done | `/ws?matchId=<id>&since=<seq>` live-only without `since`, replay-before-live with `since` |
| **M4** | Predictions & Leaderboard | ✅ Done | One per user per `cycle + innings + over`, server-locked on start, `10` / `3` pt scoring, live WS ranks |
| **M5** | Fan Chat | ✅ Done | Realtime WS chat, `5 msgs / 10s` sliding-window limit (`429`), English + Hinglish + Groq moderation (`422`) |
| **M6** | Grounded AI | ✅ Done | Non-blocking batched ball commentary + SQL-grounded *Ask the match* with strict refusals |
| **M7** | Product Quality | ✅ Done | Responsive dark/light UI, loading/empty/error states, ARIA live regions, keyboard nav, 44px tap targets |
| **G1** | Redis Pub/Sub Scaling | ✅ Done | Optional `REDIS_URL` adapter (`server/src/ws/redisAdapter.ts`) for 2+ server instances |
| **G2** | AI Innings Summary | ✅ Done | 3 grounded highlights + summary generated after each innings (`GET /api/matches/:id/summary`) |
| **Bonus** | PWA · Offline · Voice · Alerts | ✅ Done | `manifest.webmanifest`, `sw.js` offline scorecard cache, voice *Ask* (`Mic`), wicket notifications toggle |

---

## API Contract

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{ "status": "ok" }` (never touches DB) |
| `POST` | `/api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` |
| `POST` | `/api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET` | `/api/matches` | Public | Lists matches with live scoreboard |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Every delivery with `seq > since` in ascending order |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Live-only without `since`; replays missed balls then streams `{ type: "ball", seq, ball, scoreboard }` |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` where bucket is `0-5`, `6-10`, or `11+` |
| `GET` | `/api/matches/:id/leaderboard` | Public | Ranked fan scores (`10` exact, `3` adjacent) |
| `GET` / `POST` | `/api/matches/:id/chat` | Public / Bearer | `{ text }` — rate-limited (`429`) & moderated (`422`) |
| `POST` | `/api/matches/:id/ask` | Public | `{ question }` → `{ answer, intent, refused }` |
| `GET` | `/api/matches/:id/summary` | Public | Latest innings summary with 3 grounded highlights |
| `POST` | `/api/matches/:id/simulate` | Admin | Manually advance the match by `count` (1–30) deliveries |

---

## Tech Stack

- **Backend:** Node.js, TypeScript, Express, native `ws`
- **Database & Scaling:** Supabase Postgres (`pg`), optional Redis Pub/Sub (`redis`)
- **AI / Moderation:** Groq (`llama-3.1-8b-instant`) primary → Gemini (`gemini-2.0-flash`) fallback
- **Frontend:** React 19, Vite, Tailwind CSS v4, Service Worker (PWA)
- **Testing & Hosting:** Vitest, Supertest, Render

---

## Reliability & Performance

- **Broadcast Hot Path:** Scoreboard is computed from already-fetched cycle balls and broadcast immediately with zero extra DB queries or AI awaits.
- **WebSocket Safety:** 30s ping/pong heartbeat terminates dead sockets; slow clients exceeding `1 MB` `bufferedAmount` are dropped and cleaned up.
- **Simulator Resilience:** Global `unhandledRejection`/`uncaughtException` handlers, Postgres pool timeouts (`5s` connect / `10s` statement) with retry on ball writes, non-overlapping ticks that skip failed runs without resetting `seq`, and a 15s watchdog that auto-restarts stalled loops.
- **Bounded Memory:** Rate-limit map (`5,000` keys cap + expiry), WS replay buffer (`120` frames), commentary queue (`25`), LLM cache (`500` entries, 10m TTL), and demo cycle pruning in `200`-row batches.
- **LLM Fault Isolation:** `5s` timeout, 1 retry, `60s` circuit breaker after 3 consecutive failures, and deterministic template fallbacks. Missing LLM keys never crash startup.
- **Safe API Errors:** Global JSON error handler hides stack traces; `/api/health` never touches Postgres.

---

## Local Setup

```bash
git clone https://github.com/yashsri2802/Krikbuzz-Live.git
cd Krikbuzz-Live
npm ci
cp .env.example .env
npm run build
npm start
```

Open `http://localhost:3000`. *(Without `DATABASE_URL` in development, the server automatically falls back to in-memory stores for fast local testing.)*

### Environment Variables
See [`.env.example`](.env.example): `PORT`, `NODE_ENV`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `DATABASE_URL`, `ADMIN_EMAIL`, `GROQ_API_KEY`, `GEMINI_API_KEY`, and optional `REDIS_URL`.

### Verification & Load Test
```bash
npm run typecheck
npm test
npm run build
npx tsx scripts/load-test.ts wss://krikbuzz-live-mchq.onrender.com demo 50 12000
```

---

## Test Logins & Roles

- **Fan account:** Sign up with any email at `/signup` (or `POST /api/auth/signup`). Any client-supplied `role` field is ignored — signups are always assigned `fan`.
- **Admin account:** Sign up with the exact email configured in the server's `ADMIN_EMAIL` environment variable. Only `admin` users can call `POST /api/matches/:id/simulate`.

---

## Walkthrough Quick Reference

<details>
<summary><strong>1. How does a reconnecting fan get missed balls without gaps or duplicates?</strong></summary>

The client tracks `lastSeqRef` and reconnects to `/ws?matchId=demo&since=<lastSeq>`. The server (`server/src/ws/hub.ts`) replays every delivery with `seq > since` in ascending order from its pre-serialized 120-ball ring buffer (falling back to Postgres if older), buffers any concurrent live deliveries while replaying, deduplicates via `lastSentSeq`, and then switches the socket to live streaming.
</details>

<details>
<summary><strong>2. How do we prevent the AI from inventing match stats?</strong></summary>

In `server/src/ai/ask.ts`, hard refusal patterns reject out-of-scope questions (`career`, `history`, `weather`, `future`, etc.) before any LLM call. The LLM only classifies the question into a fixed enum of intents (`top_scorer`, `top_bowler`, `score`, `run_rate`, `wickets`, `boundaries`, `extras`, `last_ball`, `unsupported`). Every number in the response is calculated directly from stored match deliveries.
</details>

<details>
<summary><strong>3. What breaks first at 100,000 concurrent fans?</strong></summary>

1. **Single-node WebSocket fan-out:** One Node.js event loop writing to 100k sockets saturates CPU, memory, and file descriptors — solve with a horizontally scaled WS gateway tier behind a load balancer using Redis Pub/Sub / NATS.
2. **Reconnect DB read storm:** Simultaneous reconnects older than the ring buffer hit Postgres directly — serve recent ball windows from Redis sorted sets.
3. **In-memory rate limits & summaries:** Move rate limiting to Redis for consistent cross-instance enforcement.
4. **LLM rate limits:** Already isolated via batching, caching, timeouts, circuit breakers, and deterministic fallbacks.
</details>

---

## Assumptions

1. **Demo match format:** `demo` runs as a looping 5-over-per-innings T5 (`IND vs AUS — Demo T5`) so innings summaries, prediction scoring, and cycle resets occur quickly during evaluation.
2. **Monotonic `seq`:** `matches.next_seq` only ever increases across demo cycles; old cycles are pruned in batches without resetting `seq`.
3. **Password policy:** Minimum 6 characters, hashed with `bcryptjs` (10 salt rounds).
4. **Single-server deploy:** Express serves the compiled React client (`client/dist`) alongside `/api/*` and `/ws`.

---

## More Docs

- [`ARCHITECTURE.md`](ARCHITECTURE.md) — System diagram, Postgres data model, key flows, and trade-offs
- [`AI_LOG.md`](AI_LOG.md) — Honest log of what AI wrote, bugs caught, and how they were fixed
- [`SPEC.md`](SPEC.md) — Original competition specification
