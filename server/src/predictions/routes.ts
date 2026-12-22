import crypto from "crypto";
import { Router } from "express";
import { requireAuth } from "../auth/middleware";
import { MatchStore } from "../match/types";
import { isOverLocked, isValidBucket, scorePrediction } from "./scoring";
import { PredictionStore } from "./types";

export interface PredictionRouterOptions {
  matchStore: MatchStore;
  predictionStore: PredictionStore;
  jwtSecret: string;
}

export async function scoreCompletedOver(
  matchStore: MatchStore,
  predictionStore: PredictionStore,
  matchId: string,
  cycle: number,
  innings: 1 | 2,
  overNum: number
): Promise<number> {
  const cycleBalls = await matchStore.getCycleBalls(matchId, cycle);
  const overRuns = cycleBalls
    .filter((b) => b.innings === innings && b.overNum === overNum)
    .reduce((sum, b) => sum + b.totalRuns, 0);

  const pending = await predictionStore.getUnscoredForOver(matchId, cycle, innings, overNum);
  for (const p of pending) {
    const pts = scorePrediction(p.bucket, overRuns);
    await predictionStore.setPoints(p.id, pts);
  }
  return pending.length;
}

export function createPredictionRouter(options: PredictionRouterOptions): Router {
  const router = Router();
  const { matchStore, predictionStore, jwtSecret } = options;

  router.post("/:id/predictions", requireAuth(jwtSecret), async (req, res) => {
    const matchId = req.params.id;
    const user = req.user!;
    const innings = Number(req.body?.innings);
    const over = Number(req.body?.over);
    const bucket = req.body?.bucket;

    if (innings !== 1 && innings !== 2) {
      res.status(400).json({ error: "innings must be 1 or 2" });
      return;
    }
    if (!Number.isInteger(over) || over < 1) {
      res.status(400).json({ error: "over must be a positive integer" });
      return;
    }
    if (!isValidBucket(bucket)) {
      res.status(400).json({ error: "bucket must be one of: 0-5, 6-10, 11+" });
      return;
    }

    try {
      const match = await matchStore.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
      }
      if (over > match.oversPerInnings) {
        res.status(400).json({ error: `over must be between 1 and ${match.oversPerInnings}` });
        return;
      }

      const cycleBalls = await matchStore.getCycleBalls(matchId, match.currentCycle);
      const inningsBalls = cycleBalls.filter((b) => b.innings === match.currentInnings);
      const legalBallsInInnings = inningsBalls.filter((b) => b.isLegal).length;
      const currentOverNum = Math.floor(legalBallsInInnings / 6) + 1;
      const currentOverBallsCount = inningsBalls.filter((b) => b.overNum === currentOverNum).length;

      if (
        isOverLocked({
          currentInnings: match.currentInnings,
          targetInnings: innings,
          targetOver: over,
          currentOverBallsCount,
          currentOverNum,
        })
      ) {
        res.status(409).json({ error: "Predictions for this over are locked" });
        return;
      }

      const prediction = await predictionStore.createPrediction({
        id: crypto.randomUUID(),
        matchId,
        cycle: match.currentCycle,
        innings,
        overNum: over,
        userId: user.id,
        userName: user.name,
        bucket,
      });

      res.status(201).json({ prediction });
    } catch (err) {
      if (err instanceof Error && err.message === "DUPLICATE_PREDICTION") {
        res.status(409).json({ error: "You already predicted this over" });
        return;
      }
      console.error("Create prediction error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.get("/:id/leaderboard", async (req, res) => {
    const matchId = req.params.id;
    try {
      const match = await matchStore.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
      }
      const leaderboard = await predictionStore.getLeaderboard(matchId);
      res.json({ leaderboard });
    } catch (err) {
      console.error("Leaderboard error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  return router;
}
