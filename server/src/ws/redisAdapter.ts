import crypto from "crypto";
import { createClient, RedisClientType } from "redis";

export interface PubSubMessage {
  originInstanceId: string;
  matchId: string;
  payload: Record<string, unknown>;
}

export class RedisWsAdapter {
  private readonly instanceId = crypto.randomUUID();
  private pubClient: RedisClientType | null = null;
  private subClient: RedisClientType | null = null;
  private readonly channel = "krikbuzz:ws:events";

  constructor(private readonly redisUrl: string) {}

  async connect(onRemoteEvent: (matchId: string, payload: Record<string, unknown>) => void): Promise<void> {
    this.pubClient = createClient({ url: this.redisUrl });
    this.subClient = this.pubClient.duplicate();

    this.pubClient.on("error", (err) => {
      console.error("Redis pub error:", err.message);
    });
    this.subClient.on("error", (err) => {
      console.error("Redis sub error:", err.message);
    });

    await Promise.all([this.pubClient.connect(), this.subClient.connect()]);

    await this.subClient.subscribe(this.channel, (raw) => {
      try {
        const msg = JSON.parse(raw) as PubSubMessage;
        // Ignore messages published by this same server instance
        if (msg.originInstanceId === this.instanceId) return;
        onRemoteEvent(msg.matchId, msg.payload);
      } catch {
        // Ignore malformed pub/sub payloads
      }
    });
  }

  async publish(matchId: string, payload: Record<string, unknown>): Promise<void> {
    if (!this.pubClient?.isOpen) return;
    const message: PubSubMessage = {
      originInstanceId: this.instanceId,
      matchId,
      payload,
    };
    await this.pubClient.publish(this.channel, JSON.stringify(message));
  }

  async close(): Promise<void> {
    const tasks: Array<Promise<unknown>> = [];
    if (this.subClient?.isOpen) tasks.push(this.subClient.quit());
    if (this.pubClient?.isOpen) tasks.push(this.pubClient.quit());
    await Promise.all(tasks);
  }
}
