import http from "http";
import { URL } from "url";
import { WebSocket, WebSocketServer } from "ws";
import { BallRecord, MatchStore, Scoreboard } from "../match/types";
import { RedisWsAdapter } from "./redisAdapter";

interface ClientState {
  ws: WebSocket;
  matchId: string;
  ready: boolean;
  lastSentSeq: number;
  buffer: string[];
  bufferSeqs: number[];
}

export interface WsBallMessage {
  type: "ball";
  seq: number;
  ball: BallRecord;
  scoreboard?: Scoreboard;
}

export class MatchWsHub {
  private readonly wss: WebSocketServer;
  private readonly rooms = new Map<string, Set<ClientState>>();
  private redisAdapter: RedisWsAdapter | null = null;

  constructor(
    server: http.Server,
    private readonly matchStore: MatchStore,
    path = "/ws"
  ) {
    this.wss = new WebSocketServer({ server, path });
    this.wss.on("connection", (ws, req) => {
      this.handleConnection(ws, req).catch((err) => {
        console.error("WS connection error:", err);
        ws.close(1011, "Internal error");
      });
    });
  }

  async attachRedis(redisUrl: string): Promise<void> {
    const adapter = new RedisWsAdapter(redisUrl);
    await adapter.connect((matchId, payload) => {
      if (payload.type === "ball" && payload.ball) {
        this.deliverBallLocal(
          matchId,
          payload.ball as BallRecord,
          payload.scoreboard as Scoreboard | undefined
        );
      } else {
        this.deliverEventLocal(matchId, payload);
      }
    });
    this.redisAdapter = adapter;
  }

  private async handleConnection(ws: WebSocket, req: http.IncomingMessage): Promise<void> {
    const baseUrl = `http://${req.headers.host ?? "localhost"}`;
    const parsed = new URL(req.url ?? "/ws", baseUrl);
    const matchId = parsed.searchParams.get("matchId") ?? "demo";
    const rawSince = parsed.searchParams.get("since");
    const sinceSeq = rawSince !== null && rawSince !== "" ? Math.max(0, Math.floor(Number(rawSince))) : 0;

    if (!Number.isFinite(sinceSeq)) {
      ws.close(1008, "Invalid since parameter");
      return;
    }

    const client: ClientState = {
      ws,
      matchId,
      ready: false,
      lastSentSeq: sinceSeq,
      buffer: [],
      bufferSeqs: [],
    };

    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(matchId, room);
    }
    room.add(client);

    ws.on("close", () => {
      const r = this.rooms.get(matchId);
      if (r) {
        r.delete(client);
        if (r.size === 0) this.rooms.delete(matchId);
      }
    });

    ws.on("error", () => {
      // handled on close
    });

    // Replay missed balls before enabling live sends (no gap, no duplicates)
    const missed = await this.matchStore.getBallsSince(matchId, sinceSeq);
    for (const ball of missed) {
      if (ball.seq <= client.lastSentSeq) continue;
      if (ws.readyState === WebSocket.OPEN) {
        const msg: WsBallMessage = { type: "ball", seq: ball.seq, ball };
        ws.send(JSON.stringify(msg));
        client.lastSentSeq = ball.seq;
      }
    }

    // Flush any live balls that arrived during replay
    for (let i = 0; i < client.buffer.length; i += 1) {
      const seq = client.bufferSeqs[i];
      if (seq > client.lastSentSeq && ws.readyState === WebSocket.OPEN) {
        ws.send(client.buffer[i]);
        client.lastSentSeq = seq;
      }
    }
    client.buffer = [];
    client.bufferSeqs = [];
    client.ready = true;
  }

  broadcastBall(matchId: string, ball: BallRecord, scoreboard?: Scoreboard): void {
    this.deliverBallLocal(matchId, ball, scoreboard);
    void this.redisAdapter?.publish(matchId, { type: "ball", seq: ball.seq, ball, scoreboard });
  }

  private deliverBallLocal(matchId: string, ball: BallRecord, scoreboard?: Scoreboard): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    const msg: WsBallMessage = {
      type: "ball",
      seq: ball.seq,
      ball,
      scoreboard,
    };
    const payload = JSON.stringify(msg);

    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (!client.ready) {
        client.buffer.push(payload);
        client.bufferSeqs.push(ball.seq);
        continue;
      }
      if (ball.seq > client.lastSentSeq) {
        client.ws.send(payload);
        client.lastSentSeq = ball.seq;
      }
    }
  }

  broadcastEvent(matchId: string, event: Record<string, unknown>): void {
    this.deliverEventLocal(matchId, event);
    void this.redisAdapter?.publish(matchId, event);
  }

  private deliverEventLocal(matchId: string, event: Record<string, unknown>): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;
    const payload = JSON.stringify(event);
    for (const client of room) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(payload);
      }
    }
  }

  clientCount(matchId?: string): number {
    if (matchId) return this.rooms.get(matchId)?.size ?? 0;
    let total = 0;
    for (const room of this.rooms.values()) total += room.size;
    return total;
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      const cleanup = () => this.wss.close(() => resolve());
      if (this.redisAdapter) {
        this.redisAdapter.close().finally(cleanup);
      } else {
        cleanup();
      }
    });
  }
}
