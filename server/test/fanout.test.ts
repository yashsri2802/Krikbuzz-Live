import http from "http";
import { describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { computeScoreboard } from "../src/match/scoring";
import { InMemoryMatchStore } from "../src/match/store";
import { MatchWsHub, WsBallMessage } from "../src/ws/hub";

describe("MatchWsHub 50-client fan-out performance", () => {
  it("delivers each ball to 50 clients within 300ms with a single JSON.stringify", async () => {
    const matchStore = new InMemoryMatchStore();
    const server = http.createServer();
    const hub = new MatchWsHub(server, matchStore, "/ws");

    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Expected TCP address");
    }

    const wsUrl = `ws://127.0.0.1:${addr.port}/ws?matchId=demo&since=0`;
    const clientCount = 50;
    const clients: WebSocket[] = [];
    const arrivals: number[] = [];

    try {
      await Promise.all(
        Array.from({ length: clientCount }, () => {
          return new Promise<void>((resolve, reject) => {
            const ws = new WebSocket(wsUrl);
            clients.push(ws);
            ws.once("open", () => resolve());
            ws.once("error", reject);
          });
        })
      );

      // Give server one tick to mark all 50 clients ready
      await new Promise((resolve) => setTimeout(resolve, 25));

      const receivedPromises = clients.map(
        (ws) =>
          new Promise<WsBallMessage>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("Client timed out")), 1000);
            ws.once("message", (raw) => {
              arrivals.push(performance.now());
              clearTimeout(timer);
              resolve(JSON.parse(raw.toString()) as WsBallMessage);
            });
          })
      );

      const { ball, match } = await matchStore.appendBall("demo", {
        innings: 1,
        overNum: 1,
        ballInOver: 1,
        isLegal: true,
        runsBatter: 4,
        extras: 0,
        extraType: null,
        isWicket: false,
        wicketType: null,
        batter: "R. Sharma",
        bowler: "M. Starc",
        commentary: "FOUR!",
      });
      const scoreboard = computeScoreboard(match, [ball]);

      const stringifySpy = vi.spyOn(JSON, "stringify");
      hub.broadcastBall("demo", ball, scoreboard);
      expect(stringifySpy).toHaveBeenCalledTimes(1);
      stringifySpy.mockRestore();

      const messages = await Promise.all(receivedPromises);
      expect(messages).toHaveLength(clientCount);
      expect(messages.every((m) => m.type === "ball" && m.seq === 1)).toBe(true);

      const minArrival = Math.min(...arrivals);
      const maxArrival = Math.max(...arrivals);
      const spreadMs = maxArrival - minArrival;
      expect(spreadMs).toBeLessThan(300);
    } finally {
      for (const ws of clients) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      await hub.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
