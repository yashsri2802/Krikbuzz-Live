import http from "http";
import { URL } from "url";
import { WebSocket, WebSocketServer } from "ws";
import { BallRecord, MatchStore, Scoreboard } from "../match/types";
import { RedisWsAdapter } from "./redisAdapter";

interface ClientState {
  ws: WebSocket;
  matchId: string;
  ready: boolean;
  isAlive: boolean;
  lastSentSeq: number;
  buffer: string[];
  bufferSeqs: number[];
}

const MAX_BUFFERED_BYTES = 1_048_576; // 1 MB backpressure limit
const HEARTBEAT_INTERVAL_MS = 30_000;
const MAX_CLIENT_BUFFER_ITEMS = 200;

export interface WsBallMessage {
  type: "ball";
  seq: number;
  ball: BallRecord;
  scoreboard?: Scoreboard;
}

interface CachedBallFrame {
  seq: number;
  payload: string;
}

const MAX_RECENT_FRAMES = 120;

export class MatchWsHub {
  private readonly wss: WebSocketServer;
  private readonly rooms = new Map<string, Set<ClientState>>();
  private readonly recentBalls = new Map<string, CachedBallFrame[]>();
  private redisAdapter: RedisWsAdapter | null = null;
  private readonly heartbeatTimer: NodeJS.Timeout;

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

    this.heartbeatTimer = setInterval(() => {
      try {
        for (const room of this.rooms.values()) {
          for (const client of Array.from(room)) {
            if (!client.isAlive || client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
              this.dropClient(client);
              continue;
            }
            client.isAlive = false;
            try {
              if (client.ws.readyState === WebSocket.OPEN) {
                client.ws.ping();
              }
            } catch {
              this.dropClient(client);
            }
          }
        }
      } catch (err) {
        console.error("WS heartbeat error:", err);
      }
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref?.();
  }

  private removeClient(client: ClientState): void {
    client.buffer = [];
    client.bufferSeqs = [];
    const r = this.rooms.get(client.matchId);
    if (r) {
      r.delete(client);
      if (r.size === 0) this.rooms.delete(client.matchId);
    }
  }

  private dropClient(client: ClientState): void {
    this.removeClient(client);
    try {
      client.ws.terminate();
    } catch {
      // ignore already-closed socket
    }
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

  private getCachedReplay(matchId: string, sinceSeq: number): CachedBallFrame[] | null {
    const cache = this.recentBalls.get(matchId);
    if (!cache || cache.length === 0) return null;
    const oldest = cache[0].seq;
    // Cache covers all balls after sinceSeq without needing a DB query
    if (sinceSeq >= oldest - 1) {
      return cache.filter((frame) => frame.seq > sinceSeq);
    }
    return null;
  }

  private recordCachedFrame(matchId: string, seq: number, payload: string): void {
    let cache = this.recentBalls.get(matchId);
    if (!cache) {
      cache = [];
      this.recentBalls.set(matchId, cache);
    }
    if (cache.length > 0 && cache[cache.length - 1].seq >= seq) return;
    cache.push({ seq, payload });
    if (cache.length > MAX_RECENT_FRAMES) {
      cache.shift();
    }
  }

  private async handleConnection(ws: WebSocket, req: http.IncomingMessage): Promise<void> {
    const baseUrl = `http://${req.headers.host ?? "localhost"}`;
    const parsed = new URL(req.url ?? "/ws", baseUrl);
    const matchId = parsed.searchParams.get("matchId") ?? "demo";
    const rawSince = parsed.searchParams.get("since");
    const hasSince = rawSince !== null && rawSince !== "";
    const sinceSeq = hasSince ? Math.floor(Number(rawSince)) : 0;

    if (hasSince && (!Number.isFinite(sinceSeq) || sinceSeq < 0)) {
      ws.close(1008, "Invalid since parameter");
      return;
    }

    const client: ClientState = {
      ws,
      matchId,
      ready: !hasSince,
      isAlive: true,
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

    ws.on("pong", () => {
      client.isAlive = true;
    });

    ws.on("close", () => {
      this.removeClient(client);
    });

    ws.on("error", () => {
      this.dropClient(client);
    });

    // Without "since": live-only from this moment forward (no replay)
    if (!hasSince) {
      return;
    }

    // Fast path: replay from pre-serialized in-memory ring buffer (zero DB query, zero JSON.stringify)
    const cachedReplay = this.getCachedReplay(matchId, sinceSeq);
    if (cachedReplay !== null) {
      for (const frame of cachedReplay) {
        if (frame.seq <= client.lastSentSeq) continue;
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(frame.payload);
          client.lastSentSeq = frame.seq;
        }
      }
      client.ready = true;
      return;
    }

    // Fallback: replay missed balls from DB before enabling live sends (no gap, no duplicates)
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
    if (this.redisAdapter) {
      void this.redisAdapter.publish(matchId, { type: "ball", seq: ball.seq, ball, scoreboard });
    }
  }

  private deliverBallLocal(matchId: string, ball: BallRecord, scoreboard?: Scoreboard): void {
    // Stringify once per ball, reuse across every client and the in-memory replay buffer
    const msg: WsBallMessage = {
      type: "ball",
      seq: ball.seq,
      ball,
      scoreboard,
    };
    const payload = JSON.stringify(msg);
    this.recordCachedFrame(matchId, ball.seq, payload);

    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
        this.dropClient(client);
        continue;
      }
      if (!client.ready) {
        if (client.buffer.length >= MAX_CLIENT_BUFFER_ITEMS) {
          this.dropClient(client);
          continue;
        }
        client.buffer.push(payload);
        client.bufferSeqs.push(ball.seq);
        continue;
      }
      if (ball.seq > client.lastSentSeq) {
        try {
          client.ws.send(payload);
          client.lastSentSeq = ball.seq;
        } catch {
          this.dropClient(client);
        }
      }
    }
  }

  broadcastEvent(matchId: string, event: Record<string, unknown>): void {
    this.deliverEventLocal(matchId, event);
    if (this.redisAdapter) {
      void this.redisAdapter.publish(matchId, event);
    }
  }

  private deliverEventLocal(matchId: string, event: Record<string, unknown>): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;
    const payload = JSON.stringify(event);
    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
        this.dropClient(client);
        continue;
      }
      try {
        client.ws.send(payload);
      } catch {
        this.dropClient(client);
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
    clearInterval(this.heartbeatTimer);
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
