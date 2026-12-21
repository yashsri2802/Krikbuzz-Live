import express from "express";
import { createAuthRouter } from "./auth/routes";
import { InMemoryUserStore } from "./auth/store";
import { UserStore } from "./auth/types";

export interface AppDependencies {
  userStore?: UserStore;
  jwtSecret?: string;
  jwtExpiresIn?: string;
  adminEmail?: string;
}

export function createApp(deps: AppDependencies = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json());

  const userStore = deps.userStore ?? new InMemoryUserStore();
  const jwtSecret = deps.jwtSecret ?? process.env.JWT_SECRET ?? "dev-insecure-secret-change-me";
  const jwtExpiresIn = deps.jwtExpiresIn ?? process.env.JWT_EXPIRES_IN ?? "7d";
  const adminEmail = deps.adminEmail ?? process.env.ADMIN_EMAIL;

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

  return app;
}
