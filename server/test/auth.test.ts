import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { requireAuth, requireRole } from "../src/auth/middleware";
import { InMemoryUserStore } from "../src/auth/store";

const TEST_SECRET = "test-jwt-secret";
const ADMIN_EMAIL = "admin@krikbuzz.live";

function buildTestApp() {
  return createApp({
    userStore: new InMemoryUserStore(),
    jwtSecret: TEST_SECRET,
    adminEmail: ADMIN_EMAIL,
  });
}

describe("Health & Auth contract", () => {
  it("GET /api/health returns status ok", async () => {
    const res = await request(buildTestApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("POST /api/auth/signup creates fan user and ignores client role", async () => {
    const app = buildTestApp();
    const res = await request(app).post("/api/auth/signup").send({
      email: "fan@example.com",
      password: "password123",
      name: "Virat Fan",
      role: "admin",
    });

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.user).toMatchObject({
      email: "fan@example.com",
      name: "Virat Fan",
      role: "fan",
    });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it("POST /api/auth/signup rejects duplicate email and weak password", async () => {
    const app = buildTestApp();
    const weak = await request(app).post("/api/auth/signup").send({
      email: "short@example.com",
      password: "123",
      name: "Short",
    });
    expect(weak.status).toBe(400);

    await request(app).post("/api/auth/signup").send({
      email: "dup@example.com",
      password: "password123",
      name: "First",
    });
    const dup = await request(app).post("/api/auth/signup").send({
      email: "dup@example.com",
      password: "password123",
      name: "Second",
    });
    expect(dup.status).toBe(409);
  });

  it("POST /api/auth/login validates credentials and returns token", async () => {
    const app = buildTestApp();
    await request(app).post("/api/auth/signup").send({
      email: "rohit@example.com",
      password: "password123",
      name: "Rohit Fan",
    });

    const badPass = await request(app).post("/api/auth/login").send({
      email: "rohit@example.com",
      password: "wrong",
    });
    expect(badPass.status).toBe(401);

    const unknown = await request(app).post("/api/auth/login").send({
      email: "nobody@example.com",
      password: "password123",
    });
    expect(unknown.status).toBe(401);

    const ok = await request(app).post("/api/auth/login").send({
      email: "rohit@example.com",
      password: "password123",
    });
    expect(ok.status).toBe(200);
    expect(typeof ok.body.token).toBe("string");
    expect(ok.body.user.email).toBe("rohit@example.com");
  });

  it("enforces bearer auth and admin role guard on protected routes", async () => {
    const app = buildTestApp();
    const guarded = express();
    guarded.use(app);
    guarded.post(
      "/api/test-admin",
      requireAuth(TEST_SECRET),
      requireRole("admin"),
      (_req, res) => res.json({ ok: true })
    );

    const fanSignup = await request(guarded).post("/api/auth/signup").send({
      email: "fan2@example.com",
      password: "password123",
      name: "Fan Two",
    });
    const adminSignup = await request(guarded).post("/api/auth/signup").send({
      email: ADMIN_EMAIL,
      password: "password123",
      name: "Admin",
    });

    const noToken = await request(guarded).post("/api/test-admin");
    expect(noToken.status).toBe(401);

    const badToken = await request(guarded)
      .post("/api/test-admin")
      .set("Authorization", "Bearer not-a-token");
    expect(badToken.status).toBe(401);

    const fanAttempt = await request(guarded)
      .post("/api/test-admin")
      .set("Authorization", `Bearer ${fanSignup.body.token}`);
    expect(fanAttempt.status).toBe(403);

    const adminAttempt = await request(guarded)
      .post("/api/test-admin")
      .set("Authorization", `Bearer ${adminSignup.body.token}`);
    expect(adminAttempt.status).toBe(200);
    expect(adminAttempt.body).toEqual({ ok: true });
  });
});
