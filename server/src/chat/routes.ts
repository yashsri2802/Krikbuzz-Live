import crypto from "crypto";
import { Router } from "express";
import { requireAuth } from "../auth/middleware";
import { MatchStore } from "../match/types";
import { LlmModeratorFn, moderateMessage } from "./moderation";
import { SlidingWindowRateLimiter } from "./rateLimit";
import { ChatMessage, ChatStore } from "./store";

export interface ChatRouterOptions {
  matchStore: MatchStore;
  chatStore: ChatStore;
  jwtSecret: string;
  rateLimiter?: SlidingWindowRateLimiter;
  llmModerator?: LlmModeratorFn | null;
  onMessage?: (matchId: string, message: ChatMessage) => void;
}

export function createChatRouter(options: ChatRouterOptions): Router {
  const router = Router();
  const {
    matchStore,
    chatStore,
    jwtSecret,
    rateLimiter = new SlidingWindowRateLimiter(5, 10_000),
    llmModerator = null,
    onMessage,
  } = options;

  router.get("/:id/chat", async (req, res) => {
    const matchId = req.params.id;
    try {
      const match = await matchStore.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
      }
      const messages = await chatStore.getRecentMessages(matchId, 50);
      res.json({ messages });
    } catch (err) {
      console.error("Get chat error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/:id/chat", requireAuth(jwtSecret), async (req, res) => {
    const matchId = req.params.id;
    const user = req.user!;
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";

    if (!text) {
      res.status(400).json({ error: "Message text is required" });
      return;
    }
    if (text.length > 300) {
      res.status(400).json({ error: "Message must be 300 characters or fewer" });
      return;
    }

    const rate = rateLimiter.check(`${matchId}:${user.id}`);
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(Math.ceil(rate.retryAfterMs / 1000)));
      res.status(429).json({
        error: "Rate limit exceeded: max 5 messages per 10 seconds",
      });
      return;
    }

    try {
      const match = await matchStore.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
      }

      const mod = await moderateMessage(text, llmModerator);
      if (!mod.allowed) {
        res.status(422).json({
          error: mod.reason ?? "Message blocked by moderation",
        });
        return;
      }

      const message = await chatStore.addMessage({
        id: crypto.randomUUID(),
        matchId,
        userId: user.id,
        userName: user.name,
        text,
      });

      onMessage?.(matchId, message);
      res.status(201).json({ message });
    } catch (err) {
      console.error("Post chat error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  return router;
}
