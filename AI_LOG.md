# AI_LOG.md — Krikbuzz Live

Tracking what AI wrote, what was wrong or incomplete, and how it was fixed.

| Date | Phase / Area | What AI Wrote | Issue Found | How It Was Fixed |
|---|---|---|---|---|
| 2026-12-21 | Initial scaffold (`1267b93`) | Cursor scaffolded TypeScript + Express + Vitest (`server/src/app.ts`, `index.ts`, `app.test.ts`, configs) | No `/api/health`, no env config, no DB schema, no client scaffold yet | Continuing systematically from Phase 1 in `PLAN.md` |
| 2026-12-21 | Pre-phase docs | Created `CLAUDE.md`, `PLAN.md`, and `AI_LOG.md` aligned with `SPEC.md` and existing git history | None yet | Waiting for user approval before Phase 1 |
| 2026-12-21 | Phase 1 (client scaffold) | Installed `@vitejs/plugin-react` alongside existing `vitest@2` | Peer dependency conflict: latest `@vitejs/plugin-react@6` required `vite@8`, while `vitest@2` used `vite@5` | Pinned `@vitejs/plugin-react@^4.3.4` to match `vite@5` cleanly |
| 2026-12-21 | Phase 1 (client build) | Used `client/vite.config.ts` with `@tailwindcss/vite` | Root `package.json` is CJS so Vite failed loading ESM-only `@tailwindcss/vite` via `require` | Renamed to `client/vite.config.mts` using `fileURLToPath(import.meta.url)` |
| 2026-12-22 | Phase 1 (runtime `npm start`) | `applySchema` resolved `../../db/schema.sql` relative to `__dirname` | `tsc` does not copy `.sql` files to `dist/`, so `node dist/server/src/index.js` threw `ENOENT` | Added `process.cwd()/server/db/schema.sql` fallback lookup in `applySchema` |
| 2026-12-22 | Phase 1 (Render deploy) | `render.yaml` used `npm ci && npm run build` with `NODE_ENV=production` | `npm ci` skipped `devDependencies` (`@types/node`, `typescript`, `vite`), causing `TS2688` and global `tsc` `TS5108` errors | Updated `buildCommand` to `npm ci --include=dev && npm run build` |
| 2026-12-22 | Phase 3 (client error handling) | `handlePredict`, `handleChatSend`, `handleAuthSubmit` called `res.json()` unconditionally | Non-JSON error bodies (e.g. during redeploy) threw `SyntaxError` and showed misleading `"Network error"` | Added `.catch(() => ({}))` safe JSON parsing, HTTP status fallback, and auto-logout on `401` |
| 2026-12-22 | Phase 4 (Ask intent regex) | `classifyByKeywords` used `\b(four|six|boundar|fours|sixes)\b` | Trailing `\b` prevented `"boundaries"` from matching `"boundar"` | Changed regex to `\b(fours?|sixes?|boundar(?:y|ies)?)\b` |
| 2026-12-24 | Phase 5 (offline cache) | Saved `{ match, scoreboard }` inside `useEffect` WS `onmessage` callback | `match` closure was stale (`null`) inside the empty-deps effect | Added `matchRef` so offline cache stores the latest match metadata alongside scoreboard |
| 2026-12-24 | Realtime fan-out perf | Audited `hub.ts`, `redisAdapter.ts`, `simulator.ts`, `index.ts` | Redundant `getCycleBalls` DB call in `onBall`, awaited `pruneOldCycles`, and 50 concurrent DB replay queries + per-client `JSON.stringify` in replay loop | Documented in `PERF_DIAGNOSIS.md`; fixed with in-memory scoreboard, non-blocking prune, and cached WS replay ring buffer |
