export interface LlmOptions {
  groqApiKey?: string;
  geminiApiKey?: string;
  timeoutMs?: number;
}

export interface LlmClient {
  complete(systemPrompt: string, userPrompt: string, maxTokens?: number): Promise<string | null>;
}

export class HybridLlmClient implements LlmClient {
  private readonly cache = new Map<string, string>();
  private readonly groqApiKey?: string;
  private readonly geminiApiKey?: string;
  private readonly timeoutMs: number;

  constructor(options: LlmOptions = {}) {
    this.groqApiKey = options.groqApiKey ?? process.env.GROQ_API_KEY;
    this.geminiApiKey = options.geminiApiKey ?? process.env.GEMINI_API_KEY;
    this.timeoutMs = options.timeoutMs ?? 4500;
  }

  async complete(
    systemPrompt: string,
    userPrompt: string,
    maxTokens = 160
  ): Promise<string | null> {
    const cacheKey = `${systemPrompt.slice(0, 64)}::${userPrompt}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    let result: string | null = null;
    if (this.groqApiKey) {
      result = await this.callGroq(systemPrompt, userPrompt, maxTokens);
    }
    if (!result && this.geminiApiKey) {
      result = await this.callGemini(systemPrompt, userPrompt, maxTokens);
    }

    if (result) {
      if (this.cache.size > 500) {
        const firstKey = this.cache.keys().next().value;
        if (firstKey) this.cache.delete(firstKey);
      }
      this.cache.set(cacheKey, result);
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
