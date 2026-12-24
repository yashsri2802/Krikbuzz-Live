# Realtime WebSocket Fan-Out Diagnosis

**Symptom:** 50 WebSocket clients on the live link received the same ball with a spread of median `1659 ms`, max `1864 ms` (target: `< 1000 ms`, ideally `< 300 ms`).

## Findings (Audit of `hub.ts`, `redisAdapter.ts`, `simulator.ts`, `index.ts`)

1. **Extra Postgres query on the live broadcast path (`server/src/index.ts:58-66`) — HIGH**
   - `simulator.onBall` called `matchStore.getCycleBalls(match.id, match.currentCycle)` over the network to Supabase Postgres **before** calling `wsHub.broadcastBall(...)`.
   - `BallSimulator.simulateNextBall` already fetched `cycleBalls` right before `appendBall`, so this was a redundant remote DB round trip on every single delivery.

2. **`pruneOldCycles` awaited before `onBall` (`server/src/match/simulator.ts:137-142`) — MEDIUM**
   - When a demo cycle ended, `this.events.onBall` waited for `await this.store.pruneOldCycles(...)` to complete before broadcasting the ball.

3. **Unbuffered DB replay storm on reconnect + per-client `JSON.stringify` (`server/src/ws/hub.ts:99-107`) — HIGH**
   - When 50 clients connect/reconnect around the same time, every single connection executed `await this.matchStore.getBallsSince(matchId, sinceSeq)` against Postgres before marking `client.ready = true`.
   - Clients still inside the replay query buffered live balls and waited for Postgres to respond before flushing, creating large arrival spreads (`1.3s - 1.9s`) across the 50 clients.
   - Inside the replay loop, `JSON.stringify(msg)` was also executed per ball per client instead of reusing a cached string.

4. **Already non-blocking / clean (no change needed to contract)**
   - **Live send loop (`hub.ts:137-150`)**: `JSON.stringify(msg)` is already done **once** per broadcast, and `client.ws.send(payload)` is called synchronously without `await`.
   - **AI commentary (`index.ts:57`, `commentary.ts`)**: `commentaryWorker.enqueue(ball)` is already asynchronous and never awaited before broadcasting the ball; AI commentary arrives as a separate `{ type: "commentary", seq, commentary }` event.
   - **Redis adapter (`hub.ts:122-125`)**: `deliverBallLocal` runs before `void this.redisAdapter?.publish(...)`, and `redisAdapter` is `null` when `REDIS_URL` is unset, so there is no Redis round trip on the single-instance path.

## Planned Fixes (one commit each)
1. Remove the redundant `getCycleBalls` query from `onBall` by passing the computed `Scoreboard` from `BallSimulator`, and move `pruneOldCycles` off the critical publish path.
2. Add an in-memory serialized recent-ball ring buffer in `MatchWsHub` so simultaneous reconnecting clients replay instantly without a Postgres read storm or repeated `JSON.stringify`.
3. Add a 50-client automated WebSocket fan-out spread test in `server/test/fanout.test.ts` asserting delivery to all 50 clients well under `300 ms`.
