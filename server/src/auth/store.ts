import { Pool } from "pg";
import { StoredUser, UserStore } from "./types";

export class InMemoryUserStore implements UserStore {
  private readonly byEmail = new Map<string, StoredUser>();
  private readonly byId = new Map<string, StoredUser>();

  async findByEmail(email: string): Promise<StoredUser | null> {
    return this.byEmail.get(email.toLowerCase()) ?? null;
  }

  async findById(id: string): Promise<StoredUser | null> {
    return this.byId.get(id) ?? null;
  }

  async create(user: Omit<StoredUser, "createdAt">): Promise<StoredUser> {
    const email = user.email.toLowerCase();
    if (this.byEmail.has(email)) {
      throw new Error("DUPLICATE_EMAIL");
    }
    const stored: StoredUser = {
      ...user,
      email,
      createdAt: new Date().toISOString(),
    };
    this.byEmail.set(email, stored);
    this.byId.set(stored.id, stored);
    return stored;
  }
}

export class PgUserStore implements UserStore {
  constructor(private readonly pool: Pool) {}

  async findByEmail(email: string): Promise<StoredUser | null> {
    const result = await this.pool.query(
      `SELECT id, email, name, password_hash, role, created_at
       FROM users WHERE email = $1`,
      [email.toLowerCase()]
    );
    if (result.rows.length === 0) return null;
    const row = result.rows[0];
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.password_hash,
      role: row.role === "admin" ? "admin" : "fan",
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  async findById(id: string): Promise<StoredUser | null> {
    const result = await this.pool.query(
      `SELECT id, email, name, password_hash, role, created_at
       FROM users WHERE id = $1`,
      [id]
    );
    if (result.rows.length === 0) return null;
    const row = result.rows[0];
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.password_hash,
      role: row.role === "admin" ? "admin" : "fan",
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  async create(user: Omit<StoredUser, "createdAt">): Promise<StoredUser> {
    try {
      const result = await this.pool.query(
        `INSERT INTO users (id, email, name, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, email, name, password_hash, role, created_at`,
        [user.id, user.email.toLowerCase(), user.name, user.passwordHash, user.role]
      );
      const row = result.rows[0];
      return {
        id: row.id,
        email: row.email,
        name: row.name,
        passwordHash: row.password_hash,
        role: row.role === "admin" ? "admin" : "fan",
        createdAt: new Date(row.created_at).toISOString(),
      };
    } catch (err: unknown) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: string }).code === "23505"
      ) {
        throw new Error("DUPLICATE_EMAIL");
      }
      throw err;
    }
  }
}
