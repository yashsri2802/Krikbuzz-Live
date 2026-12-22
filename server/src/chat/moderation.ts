export interface ModerationResult {
  allowed: boolean;
  reason?: string;
}

const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(idiot|moron|stupid\s+loser|kill\s+yourself|kys|bastard|asshole|bitch|fuck(?:ing|er)?|shithead|slut|whore|nigger|faggot|retard)\b/i,
  /\b(chutiya|madarchod|bhenchod|bsdk|mc|bc|harami|kamina|gandu)\b/i,
  /\b(die\s+in\s+hell|go\s+die|murder\s+you|rape)\b/i,
];

export type LlmModeratorFn = (text: string) => Promise<ModerationResult>;

export function createGroqModerator(apiKey?: string): LlmModeratorFn | null {
  if (!apiKey) return null;
  return async (text: string): Promise<ModerationResult> => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "llama-3.1-8b-instant",
          temperature: 0,
          max_tokens: 20,
          messages: [
            {
              role: "system",
              content:
                "You moderate live cricket fan chat. Reply ONLY with 'ALLOW' or 'BLOCK' if the message contains abuse, hate speech, harassment, slurs, or threats.",
            },
            { role: "user", content: text.slice(0, 300) },
          ],
        }),
      });
      clearTimeout(timeout);
      if (!res.ok) return { allowed: true };
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const verdict = data.choices?.[0]?.message?.content?.trim().toUpperCase() ?? "";
      if (verdict.startsWith("BLOCK")) {
        return { allowed: false, reason: "Message blocked by moderation policy" };
      }
      return { allowed: true };
    } catch {
      // Never block legitimate fan chat solely because external LLM timed out
      return { allowed: true };
    }
  };
}

export async function moderateMessage(
  text: string,
  llmModerator?: LlmModeratorFn | null
): Promise<ModerationResult> {
  const normalized = text.trim();
  if (!normalized) {
    return { allowed: false, reason: "Message cannot be empty" };
  }
  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(normalized)) {
      return { allowed: false, reason: "Abusive or harmful language is not allowed" };
    }
  }
  if (llmModerator) {
    return llmModerator(normalized);
  }
  return { allowed: true };
}
