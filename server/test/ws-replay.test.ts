import http from "http";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { InMemoryMatchStore } from "../src/match/store";
import { BallSimulator } from "../src/match/simulator";
import { MatchWsHub, WsBallMessage } from "../src/ws/hub";

function collectMessages(ws: WebSocket, count: number, timeoutMs = 1500): Promise<WsBallMessage[]> {
  return new Promise((resolve, reject) => {
    const msgs: WsBallMessage[] = [];
    const timer = setTimeout(() => resolve(msgs), timeoutMs);
    ws.on("message", (raw) => {
      msgs.push(JSON.parse(raw.toString()) as WsBallMessage);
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

describe("WebSocket replay vs live-only contract", () => {
  it("without since: sends only live balls from that moment (no replay)", async () => {
    const store = new InMemoryMatchStore();
    const server = http.createServer();
    const hub = new MatchWsHub(server, store, "/ws");
    const sim = new BallSimulator(store, {
      onBall: (ball, match, scoreboard) => hub.broadcastBall(match.id, ball, scoreboard),
    });

    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Expected TCP address");

    try {
      // Simulate 3 balls BEFORE client connects
      await sim.simulateNextBall("demo");
      await sim.simulateNextBall("demo");
      await sim.simulateNextBall("demo");

      const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws?matchId=demo`);
      const msgsPromise = collectMessages(ws, 2, 400);
      await new Promise<void>((resolve) => ws.once("open", resolve));
      await new Promise((resolve) => setTimeout(resolve, 40));

      // Simulate 2 live balls AFTER client connects
      await sim.simulateNextBall("demo");
      await sim.simulateNextBall("demo");

      const msgs = await msgsPromise;
      ws.close();

      expect(msgs.map((m) => m.seq)).toEqual([4, 5]);
    } finally {
      await hub.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("with since: replays every ball after that seq in order, then streams live balls", async () => {
    const store = new InMemoryMatchStore();
    const server = http.createServer();
    const hub = new MatchWsHub(server, store, "/ws");
    const sim = new BallSimulator(store, {
      onBall: (ball, match, scoreboard) => hub.broadcastBall(match.id, ball, scoreboard),
    });

    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Expected TCP address");

    try {
      // Simulate 4 balls before reconnect
      await sim.simulateNextBall("demo");
      await sim.simulateNextBall("demo");
      await sim.simulateNextBall("demo");
      await sim.simulateNextBall("demo");

      const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws?matchId=demo&since=2`);
      const msgsPromise = collectMessages(ws, 4, 1500);
      await new Promise<void>((resolve) => ws.once("open", resolve));

      // Simulate 2 more live balls
      await sim.simulateNextBall("demo");
      await sim.simulateNextBall("demo");

      const msgs = await msgsPromise;
      ws.close();

      expect(msgs.map((m) => m.seq)).toEqual([3, 4, 5, 6]);
    } finally {
      await hub.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
