# Krikbuzz Live — Product Specification

A concise engineering specification for the real-time cricket match centre.

## 1. Problem Statement
When a live cricket match is on, thousands of fans open the same screen at once:
- Scores must update in **under 1 second** for everyone.
- Fans on flaky mobile networks must reconnect **without missing or duplicating a ball**.
- The experience should feel alive with commentary, predictions, fan chat, and Q&A.

## 2. Target Architecture
- **Web client (mobile-first):** Live scoreboard, ball-by-ball feed, over predictions, leaderboard, fan chat, and *Ask the match*.
- **Backend API & WebSocket hub:** Auth, matches, predictions, chat, ask, and a WebSocket hub fanning out every delivery to all connected fans.
- **Ball simulator:** Drives an always-live demo match with id `demo`, at least **1 delivery every 3 seconds**, looping continuously.
- **Storage & AI:** Persistent storage for users, balls, predictions, and chat; an LLM (e.g. Groq / Gemini) for commentary, Q&A intent parsing, and moderation.

## 3. Required API & WebSocket Contract

| Method / Protocol | Path | Payload / Response | Notes |
|---|---|---|---|
| `GET` | `/api/health` | `{ "status": "ok" }` | Health check |
| `POST` | `/api/auth/signup` | `{ email, password, name }` → `{ "token": "...", "user": {...} }` | Bearer auth |
| `POST` | `/api/auth/login` | `{ email, password }` → `{ "token": "...", "user": {...} }` | Bearer auth |
| `GET` | `/api/matches` | Lists available matches | Public |
| `GET` | `/api/matches/:id/balls?since=<seq>` | `{ "balls": [...] }` | Every ball after `seq` |
| `WS` | `/ws?matchId=<id>&since=<seq>` | `{ "type": "ball", "seq": <int>, ... }` | Strictly increasing `seq` |
| `POST` | `/api/matches/:id/predictions` | `{ innings, over, bucket }` | `bucket`: `0-5`, `6-10`, or `11+` |
| `GET` | `/api/matches/:id/leaderboard` | Ranked fan scores | Public |
| `POST` | `/api/matches/:id/chat` | `{ text }` | Rate-limited & moderated |
| `POST` | `/api/matches/:id/ask` | `{ question }` → `{ "answer": "..." }` | Grounded in match data |
| `POST` | `/api/matches/:id/simulate` | Admin-only manual delivery trigger | Role-guarded |

## 4. Core Requirements

### Mandatory
- **M1 — Auth & Roles:** Sign up and log in with `fan` and `admin` roles enforced on the server.
- **M2 — Live Feed:** Every delivery stored with a sequence number; accurate runs, wickets, legal-ball overs, and run rate.
- **M3 — Realtime:** WebSocket fan-out to every fan within 1 second; reconnecting clients send their last `seq` and receive all missed balls in order before live ones.
- **M4 — Predictions:** Before each over, fans predict the runs bucket (`0-5`, `6-10`, `11+`). Locked when the over starts, one prediction per fan per over, scored after the over (**10** exact, **3** adjacent), with a live leaderboard.
- **M5 — Fan Chat:** Realtime chat per match, rate limit (**5 messages / 10 seconds**), and moderation that blocks abuse (**HTTP 422**).
- **M6 — AI Features:**
  - One line of AI commentary per ball, generated only from ball data and never blocking the live feed.
  - *Ask the match* answers questions (e.g. *"who is the top scorer?"*) from stored data, never inventing numbers and refusing what data cannot answer.
- **M7 — Product Quality:** Responsive mobile UI with loading, empty, and error states plus keyboard and screen-reader basics.

### Good to Have
- **G1:** Scale the WebSocket hub across 2 instances with Redis Pub/Sub.
- **G2:** AI innings summary with 3 highlights when an innings ends.

### Bonus
- Push notifications for wickets.
- Offline-capable PWA for the scorecard.
- Voice input for *Ask the match*.

## 5. Evaluation Breakdown

| Area | Focus | Points |
|---|---|---:|
| Auth & roles | Secure auth, server-side role checks | 10 |
| Live feed & data model | Sequenced balls, replay, accurate scoreboard | 12 |
| Realtime | 50 concurrent clients receiving every ball within 1s; reconnect replay | 20 |
| Predictions & leaderboard | Locking, scoring, no duplicate predictions | 15 |
| Fan chat | Realtime delivery, rate limit, moderation | 10 |
| AI features | Grounded commentary & answers, guardrails | 18 |
| Engineering | Contract tests, unit tests, docs, commits, UX | 15 |
| Bonus | Working live bonus features | +30 |

## 6. Walkthrough Topics
1. How a reconnecting fan receives missed balls without gaps or duplicates.
2. How the AI is prevented from inventing stats.
3. What breaks first at 100,000 concurrent fans.
