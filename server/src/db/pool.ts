import fs from "fs";
import path from "path";
import { Pool } from "pg";

export function createPool(databaseUrl: string): Pool {
  const isLocal =
    databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1");

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
  });

  pool.on("error", (err) => {
    console.error("Postgres pool background error:", err.message);
  });

  return pool;
}

export async function applySchema(pool: Pool): Promise<void> {
  const candidates = [
    path.resolve(__dirname, "../../db/schema.sql"),
    path.resolve(process.cwd(), "server/db/schema.sql"),
  ];
  const schemaPath = candidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new Error(`schema.sql not found. Checked: ${candidates.join(", ")}`);
  }
  const sql = fs.readFileSync(schemaPath, "utf8");
  await pool.query(sql);
}
