import { BallRecord } from "../match/types";
import { LlmClient } from "./llm";

export interface CommentaryUpdate {
  matchId: string;
  seq: number;
  commentary: string;
}

export class BatchedCommentaryWorker {
  private readonly queue: BallRecord[] = [];
  private timer: NodeJS.Timeout | null = null;
  private flushing = false;

  constructor(
    private readonly llm: LlmClient,
    private readonly onUpdate: (update: CommentaryUpdate) => void,
    private readonly flushIntervalMs = 4000,
    private readonly maxBatchSize = 5
  ) {}

  enqueue(ball: BallRecord): void {
    this.queue.push(ball);
    // Keep queue bounded so slow LLM never causes memory growth
    if (this.queue.length > 25) {
      this.queue.shift();
    }
    if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush();
      }, this.flushIntervalMs);
    }
  }

  async flush(): Promise<void> {
    if (this.flushing || this.queue.length === 0) return;
    this.flushing = true;

    try {
      const batch = this.queue.splice(0, this.maxBatchSize);
      const systemPrompt =
        "You are a crisp cricket commentator. Write exactly ONE short exciting line (max 18 words) per ball, grounded ONLY in the given facts. Never invent speeds, fielders, or stats. Return strict JSON array of objects: [{\"seq\": number, \"line\": string}].";
      const userPrompt = JSON.stringify(
        batch.map((b) => ({
          seq: b.seq,
          over: `${b.overNum - 1}.${b.ballInOver}`,
          batter: b.batter,
          bowler: b.bowler,
          runsBatter: b.runsBatter,
          extras: b.extras,
          extraType: b.extraType,
          isWicket: b.isWicket,
          wicketType: b.wicketType,
        }))
      );

      const raw = await this.llm.complete(systemPrompt, userPrompt, 260);
      if (!raw) return;

      const jsonMatch = /\[[\s\S]*\]/.exec(raw);
      if (!jsonMatch) return;

      const parsed = JSON.parse(jsonMatch[0]) as Array<{ seq?: number; line?: string }>;
      for (const item of parsed) {
        if (typeof item.seq === "number" && typeof item.line === "string" && item.line.trim()) {
          const orig = batch.find((b) => b.seq === item.seq);
          if (orig) {
            this.onUpdate({
              matchId: orig.matchId,
              seq: orig.seq,
              commentary: item.line.trim().slice(0, 160),
            });
          }
        }
      }
    } catch {
      // Never throw or block live ball feed
    } finally {
      this.flushing = false;
    }
  }

  stop(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
