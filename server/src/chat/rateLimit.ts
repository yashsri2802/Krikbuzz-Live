export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private lastCleanupAt = Date.now();

  constructor(
    private readonly maxRequests = 5,
    private readonly windowMs = 10_000,
    private readonly maxKeys = 5_000
  ) {}

  private cleanup(now: number): void {
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.hits) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        this.hits.delete(key);
      } else {
        this.hits.set(key, fresh);
      }
    }
    while (this.hits.size >= this.maxKeys) {
      const oldestKey = this.hits.keys().next().value;
      if (oldestKey === undefined) break;
      this.hits.delete(oldestKey);
    }
    this.lastCleanupAt = now;
  }

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterMs: number } {
    if (now - this.lastCleanupAt > this.windowMs || this.hits.size >= this.maxKeys) {
      this.cleanup(now);
    }

    const cutoff = now - this.windowMs;
    const timestamps = (this.hits.get(key) ?? []).filter((t) => t > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0];
      const retryAfterMs = Math.max(0, oldest + this.windowMs - now);
      this.hits.set(key, timestamps);
      return { allowed: false, retryAfterMs };
    }

    timestamps.push(now);
    this.hits.set(key, timestamps);
    return { allowed: true, retryAfterMs: 0 };
  }
}
