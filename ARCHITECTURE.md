# Architecture — Krikbuzz Live

Real-time cricket match centre engineered for sub-second fan-out, lossless reconnect replay, and grounded AI responses.

## System Diagram

```mermaid
flowchart LR
  subgraph Client["React + Vite + Tailwind (PWA)"]
    UI["Landing · Auth · Match Centre"]
    SW["Service Worker + Offline Scorecard Cache"]
    WS_C["useMatchSocket (since replay + reconnect)"]
  end

  subgraph Server["Node.js + Express + ws (Single Service on Render)"]
    API["REST API (/api/*)"]
    SIM["BallSimulator (2.5s tick + 15s watchdog)"]
    HUB["MatchWsHub (120-ball ring buffer + 30s ping/pong)"]
    AI["BatchedCommentaryWorker & Ask Intent Classifier"]
    MOD["Chat Rate Limiter (5/10s) + Moderation"]
  end

  DB[("Supabase Postgres")]
  REDIS[("Redis Pub/Sub (optional multi-instance)")]
  LLM["Groq (primary) -> Gemini (fallback)"]

  UI --> API
  WS_C <--> HUB
  API --> DB
  SIM --> DB
  SIM -->|"immediate broadcast (no extra DB query)"| HUB
  SIM -.->|"async, non-blocking"| AI
  AI -.->|"5s timeout, 1 retry, 60s circuit breaker"| LLM
  AI -.->|"separate commentary event"| HUB
  MOD --> DB
  MOD -->|"chat event"| HUB
  HUB <-->|"if REDIS_URL set"| REDIS
```

## Data Model (Supabase Postgres)

Defined in `server/db/schema.sql`:

| Table | Purpose | Key Constraints / Indexes |
|---|---|---|
| `users` | Registered fans and admins | `UNIQUE (email)`, `role IN ('fan', 'admin')` |
| `matches` | Match metadata & live state (`demo` seeded) | `next_seq BIGINT` (strictly monotonic across cycles) |
| `balls` | Ball-by-ball deliveries | `UNIQUE (match_id, seq)`, index on `(match_id, seq)` and `(match_id, cycle, innings, over_num)` |
| `predictions` | Fan over predictions (`0-5`, `6-10`, `11+`) | `UNIQUE (match_id, cycle, innings, over_num, user_id)` |
| `chat_messages` | Realtime match chat history | Index on `(match_id, created_at DESC)` |
| `innings_summaries` | Generated innings summary & 3 highlights | `UNIQUE (match_id, cycle, innings)` |

## Key Flows

1. **Ball Publish & Fan-out**:
   `BallSimulator` appends the delivery in Postgres inside a transaction that increments `matches.next_seq`, computes the updated `Scoreboard` in memory from already-fetched cycle balls, and immediately calls `MatchWsHub.broadcastBall`. The message is `JSON.stringify`'d **once**, pushed to the 120-frame ring buffer, and written synchronously to all open sockets (no `await` per socket).
2. **Reconnect Replay (Zero Gaps, Zero Duplicates)**:
   - Without `since`: streams live balls only from connection time.
   - With `since=<seq>`: replays missed frames from the in-memory ring buffer (falling back to Postgres `SELECT ... WHERE seq > $2` if older), buffers concurrent live balls, deduplicates via `lastSentSeq`, then switches to live.
3. **Grounded AI ("Ask the Match")**:
   Hard refusal regexes block out-of-scope queries (`career`, `history`, `weather`, `future`, etc.) before any LLM call. The LLM only classifies intent into a fixed enum; every number in the reply is calculated deterministically from stored balls.

## Trade-Offs

| Decision | Benefit | Trade-off |
|---|---|---|
| Native `ws` + single Express server | Low overhead, simple Render deploy, exact `/ws` contract | Single-node bottleneck at ~100k sockets without a WS gateway fleet |
| Pre-serialized 120-frame ring buffer | Eliminates Postgres read storms & repeated `JSON.stringify` on reconnect | Reconnects older than 120 balls still fall back to Postgres |
| Asynchronous batched AI commentary | Never blocks live ball feed; respects free-tier RPM limits | AI commentary line arrives a few seconds after the deterministic fallback line |
| In-memory sliding-window rate limiter & summary map | Zero extra DB latency on hot chat/read paths | Per-instance state; move to Redis for multi-instance strict enforcement |
| Periodic demo cycle pruning (200-row batches) | Fits Supabase free-tier storage limits without resetting `seq` | Historical demo cycles beyond the latest window are intentionally removed |
| Optional Redis pub/sub (`REDIS_URL`) | Zero overhead on single instance; ready for 2+ instances | Cross-instance ordering relies on monotonic `seq` + client deduplication |
