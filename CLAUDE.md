# CLAUDE.md — Krikbuzz Live Working Rules

This file defines the strict engineering, git, and workflow rules for **Krikbuzz Live** (solo competition build; deadline **26 Dec 2026, 11:59 PM IST**). Judges test the live deployed link and inspect the commit history.

## Tech Stack
- **Backend**: Node.js + TypeScript, Express, `ws` (native WebSocket)
- **Frontend**: React + Vite + Tailwind CSS, served by the same Express server
- **Database**: Supabase Postgres (`pg`)
- **AI / LLM**: Groq primary with Gemini fallback (batched & cached; never blocks the live ball feed)
- **Testing**: Vitest + Supertest
- **Scale-out (Phase 5)**: Redis pub/sub for 2-instance WebSocket fan-out
- **Deployment**: Render

## Git Rules (Strict)
1. **Never** put the whole project or a whole feature set in one commit.
2. **One commit = one logical change** (e.g. schema, signup, login, role guard, health route).
3. Before every commit: run `npm run typecheck` and `npm test`. Commit **only** if both pass.
4. Use conventional commit messages: `feat:`, `fix:`, `test:`, `docs:`, `chore:`.
5. **Push after every commit** (`git push`).
6. Commit as the work happens. **Never** backdate, rewrite, amend, or squash history.
7. When fixing a bug, make it a separate `fix:` commit.
8. **Never** commit secrets. Keep secrets in `.env` (gitignored) and keep `.env.example` updated.

## Way of Working
1. Follow `PLAN.md` phase by phase.
2. **Do ONE phase at a time and stop.** Wait for explicit user approval before starting the next phase.
3. After each phase:
   - Explain in simple Hinglish what was built, why, and what could break.
   - Ask 3 questions to check understanding.
4. Maintain `AI_LOG.md`: record what AI wrote, what was wrong/missing, and how it was fixed.
5. If `SPEC.md` is unclear, **state the assumption in `README.md`**. Never guess silently.

## Must Get Right (Non-Negotiable)
- Follow the API contract in `SPEC.md` exactly.
- `seq` **only increases**, even when the `demo` match loops to a new cycle.
- **Reconnect replay**: no missed or duplicate balls; replay every ball after `since=<seq>` in order before delivering live balls.
- **Predictions**: one per user per `cycle + innings + over`, locked on the server once the over starts.
- **AI never blocks the ball feed**: batch and cache LLM calls; free-tier rate limits are small.
- **Ask the match**: LLM only parses the question / intent; **all numbers come from Postgres queries**. If stored data cannot answer, refuse cleanly.
- **Supabase storage limit**: prune old demo cycles safely while preserving monotonic `seq`.

## Current Progress
- Existing scaffold committed by Cursor (`1267b93`): Express + TypeScript + Vitest server skeleton.
- Docs (`CLAUDE.md`, `PLAN.md`, `AI_LOG.md`) created next; awaiting approval to start **Phase 1**.
