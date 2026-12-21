import crypto from "crypto";
import { Router } from "express";
import { hashPassword, signToken, verifyPassword } from "./crypto";
import { PublicUser, UserRole, UserStore } from "./types";

export interface AuthRouterOptions {
  userStore: UserStore;
  jwtSecret: string;
  jwtExpiresIn?: string;
  adminEmail?: string;
}

function toPublicUser(user: {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

export function createAuthRouter(options: AuthRouterOptions): Router {
  const router = Router();
  const { userStore, jwtSecret, jwtExpiresIn = "7d", adminEmail } = options;

  router.post("/signup", async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";

    if (!email || !email.includes("@")) {
      res.status(400).json({ error: "Valid email is required" });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: "Password must be at least 6 characters" });
      return;
    }
    if (!name) {
      res.status(400).json({ error: "Name is required" });
      return;
    }

    try {
      const existing = await userStore.findByEmail(email);
      if (existing) {
        res.status(409).json({ error: "Email is already registered" });
        return;
      }

      const passwordHash = await hashPassword(password);
      const role: UserRole =
        adminEmail && email === adminEmail.toLowerCase() ? "admin" : "fan";

      const created = await userStore.create({
        id: crypto.randomUUID(),
        email,
        name,
        passwordHash,
        role,
      });

      const user = toPublicUser(created);
      const token = signToken(user, jwtSecret, jwtExpiresIn);
      res.status(201).json({ token, user });
    } catch (err) {
      if (err instanceof Error && err.message === "DUPLICATE_EMAIL") {
        res.status(409).json({ error: "Email is already registered" });
        return;
      }
      console.error("Signup error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/login", async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
      res.status(400).json({ error: "Email and password are required" });
      return;
    }

    try {
      const existing = await userStore.findByEmail(email);
      if (!existing) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const valid = await verifyPassword(password, existing.passwordHash);
      if (!valid) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const user = toPublicUser(existing);
      const token = signToken(user, jwtSecret, jwtExpiresIn);
      res.json({ token, user });
    } catch (err) {
      console.error("Login error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  return router;
}
