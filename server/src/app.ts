import fs from "fs";
import path from "path";
import express, { NextFunction, Request, Response } from "express";
import { createAiRouter } from "./ai/routes";
import { HybridLlmClient, LlmClient } from "./ai/llm";
import { InningsSummary } from "./ai/summary";
import { createAuthRouter } from "./auth/routes";
import { InMemoryUserStore } from "./auth/store";
import { UserStore } from "./auth/types";
import { createGroqModerator, LlmModeratorFn } from "./chat/moderation";
import { createChatRouter } from "./chat/routes";
import { ChatMessage, ChatStore, InMemoryChatStore } from "./chat/store";
import { SlidingWindowRateLimiter } from "./chat/rateLimit";
import { createMatchRouter } from "./match/routes";
import { BallSimulator } from "./match/simulator";
import { InMemoryMatchStore } from "./match/store";
import { MatchStore } from "./match/types";
import { createPredictionRouter } from "./predictions/routes";
import { InMemoryPredictionStore } from "./predictions/store";
import { PredictionStore } from "./predictions/types";

export interface AppDependencies {
  userStore?: UserStore;
  matchStore?: MatchStore;
  predictionStore?: PredictionStore;
  chatStore?: ChatStore;
  simulator?: BallSimulator;
  jwtSecret?: string;
  jwtExpiresIn?: string;
  adminEmail?: string;
  clientDistPath?: string;
  chatRateLimiter?: SlidingWindowRateLimiter;
  llmModerator?: LlmModeratorFn | null;
  llmClient?: LlmClient | null;
  getLatestSummary?: (matchId: string) => InningsSummary | null;
  onChatMessage?: (matchId: string, message: ChatMessage) => void;
}

export function createApp(deps: AppDependencies = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json());

  const userStore = deps.userStore ?? new InMemoryUserStore();
  const matchStore = deps.matchStore ?? new InMemoryMatchStore();
  const predictionStore = deps.predictionStore ?? new InMemoryPredictionStore();
  const chatStore = deps.chatStore ?? new InMemoryChatStore();
  const simulator = deps.simulator ?? new BallSimulator(matchStore);
  const jwtSecret = deps.jwtSecret ?? process.env.JWT_SECRET ?? "dev-insecure-secret-change-me";
  const jwtExpiresIn = deps.jwtExpiresIn ?? process.env.JWT_EXPIRES_IN ?? "7d";
  const adminEmail = deps.adminEmail ?? process.env.ADMIN_EMAIL;
  const llmModerator =
    deps.llmModerator !== undefined
      ? deps.llmModerator
      : createGroqModerator(process.env.GROQ_API_KEY);
  const llmClient =
    deps.llmClient !== undefined ? deps.llmClient : new HybridLlmClient();

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use(
    "/api/auth",
    createAuthRouter({
      userStore,
      jwtSecret,
      jwtExpiresIn,
      adminEmail,
    })
  );

  app.use(
    "/api/matches",
    createMatchRouter({
      matchStore,
      simulator,
      jwtSecret,
    })
  );

  app.use(
    "/api/matches",
    createPredictionRouter({
      matchStore,
      predictionStore,
      jwtSecret,
    })
  );

  app.use(
    "/api/matches",
    createChatRouter({
      matchStore,
      chatStore,
      jwtSecret,
      rateLimiter: deps.chatRateLimiter,
      llmModerator,
      onMessage: deps.onChatMessage,
    })
  );

  app.use(
    "/api/matches",
    createAiRouter({
      matchStore,
      llm: llmClient,
      getLatestSummary: deps.getLatestSummary,
    })
  );

  const clientDist = deps.clientDistPath ?? path.resolve(process.cwd(), "client/dist");
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/") || req.path.startsWith("/ws")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  // JSON error handler — never leak stack traces to clients
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === "object" &&
      err !== null &&
      "status" in err &&
      typeof (err as { status?: unknown }).status === "number"
        ? (err as { status: number }).status
        : 500;
    if (status === 400) {
      res.status(400).json({ error: "Invalid JSON request body" });
      return;
    }
    console.error("Unhandled HTTP error:", err instanceof Error ? err.message : err);
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: "Internal server error",
    });
  });

  return app;
}
