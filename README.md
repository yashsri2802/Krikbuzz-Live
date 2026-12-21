# Krikbuzz Live

Real-time cricket match centre built with Node + TypeScript, Express, native WebSockets (`ws`), React + Vite + Tailwind CSS, and Supabase Postgres.

## Current Status
- **Phase 1 complete**: env config, `GET /api/health`, Postgres schema & pool, password hashing + JWT auth, `POST /api/auth/signup`, `POST /api/auth/login`, bearer auth & role guard middleware, contract tests, React + Vite + Tailwind client served by Express, and `render.yaml`.
- Next: **Phase 2** (ball simulator, scoring, `/api/matches`, `/ws` with replay-before-live).

## Local Setup

```bash
npm ci
cp .env.example .env
# Edit .env with your DATABASE_URL (optional for local dev; falls back to in-memory store)
# Run server + build client
npm run build
npm start
```

For development:
```bash
npm run dev          # Express API on :3000
npm run dev:client   # Vite dev server on :5173 (proxies /api and /ws to :3000)
```

Verify:
```bash
npm run typecheck
npm test
```

## Assumptions (where `SPEC.md` is open-ended)
1. **Demo match format**: `demo` is a looping 5-over-per-innings T5 match (`IND vs AUS — Demo T5`) so innings summaries, prediction scoring, and cycle resets happen quickly during evaluation.
2. **Monotonic `seq`**: `matches.next_seq` only ever increases across demo cycles. Old demo cycles are pruned from `balls` in later phases without resetting `seq`.
3. **Admin assignment**: `POST /api/auth/signup` always creates a `fan` user and ignores any client-supplied `role`. A user receives the `admin` role only if their email matches the server's `ADMIN_EMAIL` environment variable.
4. **Password policy**: Minimum 6 characters, hashed with `bcryptjs` (10 salt rounds).
5. **Local dev DB fallback**: When `DATABASE_URL` is unset in non-production, the server uses an in-memory user store with a startup warning so unit tests and local checks work cleanly. Production deploys should set `DATABASE_URL` to Supabase Postgres.
6. **Single-server deployment**: Express serves the compiled React client from `client/dist` alongside `/api/*` and `/ws`.

## Environment Variables
See `.env.example` for all supported variables. Never commit `.env`.

## Deployment (Render)
This repo includes `render.yaml` configured for:
- Build: `npm ci && npm run build`
- Start: `npm start`
- Health check: `/api/health`
- Set `DATABASE_URL` and `ADMIN_EMAIL` in Render dashboard environment variables.
