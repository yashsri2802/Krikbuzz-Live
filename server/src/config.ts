import dotenv from "dotenv";

dotenv.config();

export interface AppConfig {
  port: number;
  nodeEnv: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  databaseUrl: string | undefined;
  adminEmail: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? "development";
  const jwtSecret = env.JWT_SECRET ?? (nodeEnv === "production" ? "" : "dev-insecure-secret-change-me");

  if (nodeEnv === "production" && !jwtSecret) {
    throw new Error("JWT_SECRET must be set in production");
  }

  return {
    port: Number(env.PORT ?? 3000),
    nodeEnv,
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN ?? "7d",
    databaseUrl: env.DATABASE_URL || undefined,
    adminEmail: env.ADMIN_EMAIL ? env.ADMIN_EMAIL.toLowerCase() : undefined,
  };
}
