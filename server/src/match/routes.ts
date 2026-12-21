import { Router } from "express";
import { requireAuth, requireRole } from "../auth/middleware";
import { computeScoreboard } from "./scoring";
import { BallSimulator } from "./simulator";
import { MatchStore } from "./types";

export interface MatchRouterOptions {
  matchStore: MatchStore;
  simulator: BallSimulator;
  jwtSecret: string;
}

export function createMatchRouter(options: MatchRouterOptions): Router {
  const router = Router();
  const { matchStore, simulator, jwtSecret } = options;

  router.get("/", async (_req, res) => {
    try {
      const matches = await matchStore.listMatches();
      const enriched = await Promise.all(
        matches.map(async (m) => {
          const cycleBalls = await matchStore.getCycleBalls(m.id, m.currentCycle);
          return {
            ...m,
            scoreboard: computeScoreboard(m, cycleBalls),
          };
        })
      );
      res.json({ matches: enriched });
    } catch (err) {
      console.error("List matches error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.get("/:id/balls", async (req, res) => {
    const matchId = req.params.id;
    const rawSince = req.query.since;
    const sinceSeq =
      rawSince === undefined || rawSince === "" ? 0 : Number(rawSince);

    if (!Number.isFinite(sinceSeq) || sinceSeq < 0) {
      res.status(400).json({ error: "Query parameter 'since' must be a non-negative integer" });
      return;
    }

    try {
      const match = await matchStore.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
      }
      const balls = await matchStore.getBallsSince(matchId, Math.floor(sinceSeq));
      res.json({ balls });
    } catch (err) {
      console.error("Get balls error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post(
    "/:id/simulate",
    requireAuth(jwtSecret),
    requireRole("admin"),
    async (req, res) => {
      const matchId = req.params.id;
      const rawCount = req.body?.count;
      const count = rawCount === undefined ? 1 : Number(rawCount);

      if (!Number.isInteger(count) || count < 1 || count > 30) {
        res.status(400).json({ error: "count must be an integer between 1 and 30" });
        return;
      }

      try {
        const match = await matchStore.getMatch(matchId);
        if (!match) {
          res.status(404).json({ error: "Match not found" });
          return;
        }
        const results = [];
        for (let i = 0; i < count; i += 1) {
          results.push(await simulator.simulateNextBall(matchId));
        }
        const last = results[results.length - 1];
        res.status(201).json({
          balls: results.map((r) => r.ball),
          match: last.match,
        });
      } catch (err) {
        console.error("Simulate error:", err);
        res.status(500).json({ error: "Internal server error" });
      }
    }
  );

  return router;
}
