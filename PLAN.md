# PLAN.md — Krikbuzz Live Implementation Roadmap

> **Starting point (already committed):**
> - `01b6201` — `Initial commit` (`README.md`)
> - `b8e509e` — `Add specifications for Krikbuzz Live app` (`SPEC.md`)
> - `1267b93` — `chore: scaffold the TypeScript Express server and Vitest`

Every item below represents **one logical commit**. Before each commit: run `npm run typecheck` and `npm test`, then `git push`.

---

## Pre-Phase: Rules & Plan Docs
- [ ] `docs: add CLAUDE.md with project rules and workflow`
- [ ] `docs: add PLAN.md with phased commit roadmap`
- [ ] `docs: add AI_LOG.md to track AI contributions and fixes`

*(Stop here and wait for approval before starting Phase 1.)*

---

## Phase 1 — Setup, Schema, Auth & Roles, `/api/health`, First Deploy
Goal: Working backend connected to Supabase Postgres, auth + roles enforced on server, `/api/health`, minimal React+Vite+Tailwind client served by Express, ready for first Render deploy.

1. `chore: add env config loader and .env.example`
2. `feat: add GET /api/health endpoint`
3. `feat: add Postgres schema migration SQL and db pool`
   - Tables: `users`, `matches`, `balls`, `predictions`, `chat_messages`, `innings_summaries`, `seq_counter` (or Postgres sequence for strictly monotonic `seq`).
   - Unique constraint on predictions: `(match_id, cycle, innings, over_num, user_id)`.
4. `feat: add password hashing and JWT token helpers`
5. `feat: add POST /api/auth/signup endpoint`
6. `feat: add POST /api/auth/login endpoint`
7. `feat: add bearer auth and role guard middleware` (`fan` and `admin`)
8. `test: add health, auth, and role guard contract tests`
9. `chore: scaffold React Vite Tailwind client served by Express`
10. `chore: add Render deploy config (render.yaml)`
11. `docs: document SPEC assumptions and local setup in README.md`

---

## Phase 2 — Ball Simulator, Scoring, Balls API, WebSocket with Replay
Goal: Always-live `demo` match producing at least 1 ball every 3 seconds, looping forever with strictly increasing `seq`, accurate scorecard, replay-before-live WebSocket hub, and live scoreboard UI.

1. `feat: add cricket scoring calculator for runs, wickets, overs, and run rate`
2. `feat: add ball repository with monotonic seq and demo cycle pruning`
3. `feat: add demo ball simulator engine (3s tick, looping cycles)`
4. `feat: add GET /api/matches and GET /api/matches/:id/balls?since=<seq>`
5. `feat: add admin-only POST /api/matches/:id/simulate endpoint`
6. `feat: add WebSocket hub at /ws with replay-before-live and dedupe`
7. `test: add scoring, monotonic seq, replay, and WS contract tests`
8. `feat: build mobile-first live scoreboard and ball-by-ball feed UI`

---

## Phase 3 — Predictions, Leaderboard, Fan Chat, Rate Limit, Moderation
Goal: Over-level predictions locked on server, scored automatically after each over, live leaderboard, realtime chat with 5 msg / 10s rate limit and AI moderation returning HTTP 422 on abuse.

1. `feat: add prediction bucket validation, server lock check, and scoring logic`
2. `feat: add POST /api/matches/:id/predictions endpoint`
3. `feat: add GET /api/matches/:id/leaderboard endpoint`
4. `feat: add chat rate limiter (5 messages per 10 seconds per user/match)`
5. `feat: add chat moderation module (local guardrail + LLM hook returning 422)`
6. `feat: add POST /api/matches/:id/chat with realtime WS broadcast`
7. `test: add prediction locking, scoring, leaderboard, rate limit, and moderation tests`
8. `feat: build predictions, leaderboard, and fan chat UI`

---

## Phase 4 — AI Commentary, Ask the Match, Innings Summary, UI Polish
Goal: Non-blocking batched/cached AI commentary per ball, SQL-grounded "Ask the match" that refuses unanswerable questions, AI innings summary (3 highlights), keyboard/screen-reader polish.

1. `feat: add LLM client wrapper (Groq primary, Gemini fallback, cache)`
2. `feat: add non-blocking batched AI ball commentary worker`
3. `feat: add Ask the match intent parser and SQL-grounded stat queries`
4. `feat: add POST /api/matches/:id/ask endpoint with strict refusals`
5. `feat: add AI innings summary generator with 3 highlights`
6. `test: add AI commentary, grounded ask, and refusal guardrail tests`
7. `feat: add Ask the match UI, commentary badges, innings summary, and a11y polish`

---

## Phase 5 — Load Test (50 Clients), Redis 2-Instance Hub, PWA, Push, Voice, README
Goal: Prove 50 concurrent WS clients receive every ball within 1s, scale WS hub across 2 instances via Redis pub/sub, add bonus features, finalize docs for walkthrough.

1. `feat: add Redis pub/sub adapter for multi-instance WebSocket hub`
2. `feat: add 50-client WebSocket load test script`
3. `feat: add PWA manifest, service worker, and offline scorecard cache`
4. `feat: add Web Push notifications for wickets`
5. `feat: add voice input for Ask the match`
6. `docs: finalize README with architecture, scaling bottlenecks, and walkthrough notes`
