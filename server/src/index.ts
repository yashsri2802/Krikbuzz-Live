import http from "http";
import { createApp } from "./app";
import { BatchedCommentaryWorker } from "./ai/commentary";
import { HybridLlmClient } from "./ai/llm";
import { generateInningsSummary, InningsSummary } from "./ai/summary";
import { InMemoryUserStore, PgUserStore } from "./auth/store";
import { UserStore } from "./auth/types";
import { ChatStore, InMemoryChatStore, PgChatStore } from "./chat/store";
import { loadConfig } from "./config";
import { applySchema, createPool } from "./db/pool";
import { computeScoreboard } from "./match/scoring";
import { BallSimulator } from "./match/simulator";
import { InMemoryMatchStore, PgMatchStore } from "./match/store";
import { MatchStore } from "./match/types";
import { scoreCompletedOver } from "./predictions/routes";
import { InMemoryPredictionStore, PgPredictionStore } from "./predictions/store";
import { PredictionStore } from "./predictions/types";
import { MatchWsHub } from "./ws/hub";

async function start() {
  const config = loadConfig();
  let userStore: UserStore;
  let matchStore: MatchStore;
  let predictionStore: PredictionStore;
  let chatStore: ChatStore;

  if (config.databaseUrl) {
    const pool = createPool(config.databaseUrl);
    await applySchema(pool);
    userStore = new PgUserStore(pool);
    matchStore = new PgMatchStore(pool);
    predictionStore = new PgPredictionStore(pool);
    chatStore = new PgChatStore(pool);
    console.log("Connected to Postgres and ensured schema");
  } else {
    console.warn("DATABASE_URL not set; using in-memory stores for local dev");
    userStore = new InMemoryUserStore();
    matchStore = new InMemoryMatchStore();
    predictionStore = new InMemoryPredictionStore();
    chatStore = new InMemoryChatStore();
  }

  let wsHub: MatchWsHub | null = null;
  const llmClient = new HybridLlmClient();
  const latestSummaries = new Map<string, InningsSummary>();

  const commentaryWorker = new BatchedCommentaryWorker(llmClient, (update) => {
    wsHub?.broadcastEvent(update.matchId, {
      type: "commentary",
      seq: update.seq,
      commentary: update.commentary,
    });
  });

  const simulator = new BallSimulator(matchStore, {
    onBall: (ball, match) => {
      commentaryWorker.enqueue(ball);
      matchStore
        .getCycleBalls(match.id, match.currentCycle)
        .then((cycleBalls) => {
          const scoreboard = computeScoreboard(match, cycleBalls);
          wsHub?.broadcastBall(match.id, ball, scoreboard);
        })
        .catch(() => {
          wsHub?.broadcastBall(match.id, ball);
        });
    },
    onOverComplete: (matchId, cycle, innings, overNum) => {
      scoreCompletedOver(matchStore, predictionStore, matchId, cycle, innings, overNum)
        .then((count) => {
          if (count > 0) {
            predictionStore.getLeaderboard(matchId).then((leaderboard) => {
              wsHub?.broadcastEvent(matchId, { type: "leaderboard", leaderboard });
            });
          }
        })
        .catch((err) => {
          console.error("Over scoring error:", err);
        });
    },
    onInningsComplete: (matchId, cycle, innings) => {
      Promise.all([matchStore.getMatch(matchId), matchStore.getCycleBalls(matchId, cycle)])
        .then(async ([match, cycleBalls]) => {
          if (!match) return;
          const teamName = innings === 1 ? match.teamA : match.teamB;
          const inningsBalls = cycleBalls.filter((b) => b.innings === innings);
          const summary = await generateInningsSummary(
            matchId,
            cycle,
            innings,
            teamName,
            inningsBalls,
            llmClient
          );
          latestSummaries.set(matchId, summary);
          wsHub?.broadcastEvent(matchId, { type: "summary", summary });
        })
        .catch((err) => {
          console.error("Innings summary error:", err);
        });
    },
  });

  const app = createApp({
    userStore,
    matchStore,
    predictionStore,
    chatStore,
    simulator,
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
    adminEmail: config.adminEmail,
    llmClient,
    getLatestSummary: (matchId) => latestSummaries.get(matchId) ?? null,
    onChatMessage: (matchId, message) => {
      wsHub?.broadcastEvent(matchId, { type: "chat", message });
    },
  });

  const server = http.createServer(app);
  wsHub = new MatchWsHub(server, matchStore, "/ws");

  if (process.env.REDIS_URL) {
    try {
      await wsHub.attachRedis(process.env.REDIS_URL);
      console.log("Attached Redis pub/sub adapter to WebSocket hub");
    } catch (err) {
      console.error("Failed to connect Redis adapter, running single-instance:", err);
    }
  }

  server.listen(config.port, () => {
    console.log(`Krikbuzz Live listening on ${config.port}`);
    simulator.startLoop("demo", 2500);
  });

  const shutdown = () => {
    simulator.stopAll();
    commentaryWorker.stop();
    server.close(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
