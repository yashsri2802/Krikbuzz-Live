export interface LlmOptions {
  groqApiKey?: string;
  geminiApiKey?: string;
  timeoutMs?: number;
}

export interface LlmClient {
  complete(systemPrompt: string, userPrompt: string, maxTokens?: number): Promise<string | null>;
}

interface CacheEntry {
  value: string;
  expiresAt: number;
}

interface CircuitState {
  failures: number;
  openUntil: number;
}

const CACHE_MAX_ENTRIES = 500;
const CACHE_TTL_MS = 10 * 60_000;
const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 60_000;

export class HybridLlmClient implements LlmClient {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly circuits = {
    groq: { failures: 0, openUntil: 0 } as CircuitState,
    gemini: { failures: 0, openUntil: 0 } as CircuitState,
  };
  private readonly groqApiKey?: string;
  private readonly geminiApiKey?: string;
  private readonly timeoutMs: number;

  constructor(options: LlmOptions = {}) {
    this.groqApiKey = options.groqApiKey ?? process.env.GROQ_API_KEY;
    this.geminiApiKey = options.geminiApiKey ?? process.env.GEMINI_API_KEY;
    this.timeoutMs = options.timeoutMs ?? 5000;
  }

  private isCircuitOpen(provider: "groq" | "gemini"): boolean {
    const state = this.circuits[provider];
    return Date.now() < state.openUntil;
  }

  private recordSuccess(provider: "groq" | "gemini"): void {
    const state = this.circuits[provider];
    state.failures = 0;
    state.openUntil = 0;
  }

  private recordFailure(provider: "groq" | "gemini"): void {
    const state = this.circuits[provider];
    state.failures += 1;
    if (state.failures >= CIRCUIT_FAILURE_THRESHOLD) {
      state.openUntil = Date.now() + CIRCUIT_OPEN_MS;
      state.failures = 0;
      console.warn(`LLM circuit breaker opened for ${provider} (60s)`);
    }
  }

  private getCached(key: string): string | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }

  private setCached(key: string, value: string): void {
    const now = Date.now();
    if (this.cache.size >= CACHE_MAX_ENTRIES) {
      for (const [k, v] of this.cache) {
        if (now > v.expiresAt) this.cache.delete(k);
      }
    }
    while (this.cache.size >= CACHE_MAX_ENTRIES) {
      const firstKey = this.cache.keys().next().value;
      if (!firstKey) break;
      this.cache.delete(firstKey);
    }
    this.cache.set(key, { value, expiresAt: now + CACHE_TTL_MS });
  }

  private async tryWithRetry(
    provider: "groq" | "gemini",
    fn: () => Promise<string | null>
  ): Promise<string | null> {
    if (this.isCircuitOpen(provider)) return null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const res = await fn();
      if (res) {
        this.recordSuccess(provider);
        return res;
      }
    }
    this.recordFailure(provider);
    return null;
  }

  async complete(
    systemPrompt: string,
    userPrompt: string,
    maxTokens = 160
  ): Promise<string | null> {
    const cacheKey = `${systemPrompt.slice(0, 64)}::${userPrompt}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    let result: string | null = null;
    if (this.groqApiKey) {
      result = await this.tryWithRetry("groq", () =>
        this.callGroq(systemPrompt, userPrompt, maxTokens)
      );
    }
    if (!result && this.geminiApiKey) {
      result = await this.tryWithRetry("gemini", () =>
        this.callGemini(systemPrompt, userPrompt, maxTokens)
      );
    }

    if (result) {
      this.setCached(cacheKey, result);
    }

    return result;
  }

  private async callGroq(
    systemPrompt: string,
    userPrompt: string,
    maxTokens: number
  ): Promise<string | null> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.groqApiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "llama-3.1-8b-instant",
          temperature: 0.3,
          max_tokens: maxTokens,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      clearTimeout(timer);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content?.trim() || null;
    } catch {
      return null;
    }
  }

  private async callGemini(
    systemPrompt: string,
    userPrompt: string,
    maxTokens: number
  ): Promise<string | null> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(this.geminiApiKey!)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
            },
          ],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: maxTokens,
          },
        }),
      });
      clearTimeout(timer);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    } catch {
      return null;
    }
  }
}
