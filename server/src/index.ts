import { createApp } from "./app";
import { InMemoryUserStore, PgUserStore } from "./auth/store";
import { UserStore } from "./auth/types";
import { loadConfig } from "./config";
import { applySchema, createPool } from "./db/pool";

async function start() {
  const config = loadConfig();
  let userStore: UserStore;

  if (config.databaseUrl) {
    const pool = createPool(config.databaseUrl);
    await applySchema(pool);
    userStore = new PgUserStore(pool);
    console.log("Connected to Postgres and ensured schema");
  } else {
    console.warn("DATABASE_URL not set; using in-memory user store for local dev");
    userStore = new InMemoryUserStore();
  }

  const app = createApp({
    userStore,
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
    adminEmail: config.adminEmail,
  });

  app.listen(config.port, () => {
    console.log(`Krikbuzz Live listening on ${config.port}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
