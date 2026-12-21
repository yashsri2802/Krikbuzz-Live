import http from "http";
import request from "supertest";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createApp } from "../src/app";
import { InMemoryUserStore } from "../src/auth/store";
import { calculateRunRate, computeScoreboard, formatOvers } from "../src/match/scoring";
import { BallSimulator } from "../src/match/simulator";
import { InMemoryMatchStore } from "../src/match/store";
import { MatchWsHub, WsBallMessage } from "../src/ws/hub";

const TEST_SECRET = "phase2-test-secret";
const ADMIN_EMAIL = "admin@krikbuzz.live";

function createTestServer() {
  const userStore = new InMemoryUserStore();
  const matchStore = new InMemoryMatchStore();
  let hub: MatchWsHub | null = null;
  const simulator = new BallSimulator(matchStore, {
    onBall: (ball, match) => {
      hub?.broadcastBall(match.id, ball);
    },
  });
  const app = createApp({
    userStore,
    matchStore,
    simulator,
    jwtSecret: TEST_SECRET,
    adminEmail: ADMIN_EMAIL,
  });
  const server = http.createServer(app);
  hub = new MatchWsHub(server, matchStore, "/ws");
  return { app, server, hub, matchStore, simulator };
}

function waitForMessages(ws: WebSocket, count: number, timeoutMs = 2000): Promise<WsBallMessage[]> {
  return new Promise((resolve, reject) => {
    const msgs: WsBallMessage[] = [];
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for ${count} WS messages (got ${msgs.length})`));
    }, timeoutMs);

    ws.on("message", (data) => {
      msgs.push(JSON.parse(data.toString()) as WsBallMessage);
      if (msgs.length >= count) {
        clearTimeout(timer);
        resolve(msgs);
      }
    });
    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe("Scoring helpers", () => {
  it("formats legal overs and computes run rate accurately", () => {
    expect(formatOvers(0)).toBe("0.0");
    expect(formatOvers(5)).toBe("0.5");
    expect(formatOvers(6)).toBe("1.0");
    expect(formatOvers(13)).toBe("2.1");

    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(12, 6)).toBe(12);
    expect(calculateRunRate(15, 12)).toBe(7.5);
  });

  it("excludes wides and no-balls from legal ball count", async () => {
    const store = new InMemoryMatchStore();
    await store.appendBall("demo", {
      innings: 1,
      overNum: 1,
      ballInOver: 1,
      isLegal: false,
      runsBatter: 0,
      extras: 1,
      extraType: "wide",
      isWicket: false,
      wicketType: null,
      batter: "A",
      bowler: "B",
    });
    await store.appendBall("demo", {
      innings: 1,
      overNum: 1,
      ballInOver: 1,
      isLegal: true,
      runsBatter: 4,
      extras: 0,
      extraType: null,
      isWicket: false,
      wicketType: null,
      batter: "A",
      bowler: "B",
    });

    const match = (await store.getMatch("demo"))!;
    const cycleBalls = await store.getCycleBalls("demo", 1);
    const board = computeScoreboard(match, cycleBalls);
    expect(board.innings1.runs).toBe(5);
    expect(board.innings1.legalBalls).toBe(1);
    expect(board.innings1.overs).toBe("0.1");
    expect(board.innings1.runRate).toBe(30);
  });
});

describe("Matches API, monotonic seq, and WebSocket replay", () => {
  it("keeps seq strictly increasing across cycle loops and prunes old cycles", async () => {
    const store = new InMemoryMatchStore();
    const sim = new BallSimulator(store, {}, 1);

    let lastSeq = 0;
    for (let i = 0; i < 80; i += 1) {
      const { ball } = await sim.simulateNextBall("demo");
      expect(ball.seq).toBe(lastSeq + 1);
      lastSeq = ball.seq;
    }

    const match = (await store.getMatch("demo"))!;
    expect(match.currentCycle).toBeGreaterThanOrEqual(2);
    expect(match.nextSeq).toBe(81);

    const remaining = await store.getBallsSince("demo", 0);
    expect(remaining.every((b) => b.cycle >= match.currentCycle)).toBe(true);
  });

  it("enforces admin role on POST /api/matches/:id/simulate and supports balls?since", async () => {
    const { app } = createTestServer();

    const fanRes = await request(app).post("/api/auth/signup").send({
      email: "fan@example.com",
      password: "password123",
      name: "Fan",
    });
    const adminRes = await request(app).post("/api/auth/signup").send({
      email: ADMIN_EMAIL,
      password: "password123",
      name: "Admin",
    });

    expect((await request(app).post("/api/matches/demo/simulate")).status).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/matches/demo/simulate")
          .set("Authorization", `Bearer ${fanRes.body.token}`)
      ).status
    ).toBe(403);

    const simRes = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminRes.body.token}`)
      .send({ count: 5 });
    expect(simRes.status).toBe(201);
    expect(simRes.body.balls).toHaveLength(5);

    const since2 = await request(app).get("/api/matches/demo/balls?since=2");
    expect(since2.status).toBe(200);
    expect(since2.body.balls.map((b: { seq: number }) => b.seq)).toEqual([3, 4, 5]);

    const matchesRes = await request(app).get("/api/matches");
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches[0].id).toBe("demo");
    expect(matchesRes.body.matches[0].scoreboard.latestSeq).toBe(5);
  });

  it("replays missed balls in order before live balls with no duplicates", async () => {
    const { server, hub, simulator } = createTestServer();
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Expected TCP address");
    const wsUrl = `ws://127.0.0.1:${addr.port}/ws?matchId=demo&since=2`;

    try {
      for (let i = 0; i < 4; i += 1) {
        await simulator.simulateNextBall("demo");
      }

      const ws = new WebSocket(wsUrl);
      const messagesPromise = waitForMessages(ws, 4);

      await new Promise<void>((resolve) => ws.once("open", resolve));
      // Trigger 2 live balls immediately after open to verify replay-before-live + dedupe
      await simulator.simulateNextBall("demo");
      await simulator.simulateNextBall("demo");

      const messages = await messagesPromise;
      ws.close();

      expect(messages.every((m) => m.type === "ball")).toBe(true);
      expect(messages.map((m) => m.seq)).toEqual([3, 4, 5, 6]);
    } finally {
      await hub.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
