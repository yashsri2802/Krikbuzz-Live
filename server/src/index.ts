import http from "http";
import { createApp } from "./app";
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
  const simulator = new BallSimulator(matchStore, {
    onBall: (ball, match) => {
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
    onChatMessage: (matchId, message) => {
      wsHub?.broadcastEvent(matchId, { type: "chat", message });
    },
  });

  const server = http.createServer(app);
  wsHub = new MatchWsHub(server, matchStore, "/ws");

  server.listen(config.port, () => {
    console.log(`Krikbuzz Live listening on ${config.port}`);
    simulator.startLoop("demo", 2500);
  });

  const shutdown = () => {
    simulator.stopAll();
    server.close(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
