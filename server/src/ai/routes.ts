import { Router } from "express";
import { MatchStore } from "../match/types";
import { answerMatchQuestion } from "./ask";
import { LlmClient } from "./llm";
import { InningsSummary } from "./summary";

export interface AiRouterOptions {
  matchStore: MatchStore;
  llm?: LlmClient | null;
  getLatestSummary?: (matchId: string) => InningsSummary | null;
}

export function createAiRouter(options: AiRouterOptions): Router {
  const router = Router();
  const { matchStore, llm = null, getLatestSummary } = options;

  router.post("/:id/ask", async (req, res) => {
    const matchId = req.params.id;
    const question = typeof req.body?.question === "string" ? req.body.question : "";

    if (!question.trim()) {
      res.status(400).json({ error: "question is required" });
      return;
    }

    try {
      const match = await matchStore.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
      }

      const cycleBalls = await matchStore.getCycleBalls(matchId, match.currentCycle);
      const result = await answerMatchQuestion(question, match, cycleBalls, llm);
      res.json(result);
    } catch (err) {
      console.error("Ask error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.get("/:id/summary", async (req, res) => {
    const matchId = req.params.id;
    try {
      const match = await matchStore.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
      }
      const summary = getLatestSummary?.(matchId) ?? null;
      res.json({ summary });
    } catch (err) {
      console.error("Summary error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  return router;
}
