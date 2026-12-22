import { Pool } from "pg";
import { LeaderboardEntry, PredictionBucket, PredictionRecord, PredictionStore } from "./types";

export class InMemoryPredictionStore implements PredictionStore {
  private readonly records: PredictionRecord[] = [];
  private readonly uniqueKeys = new Set<string>();
  private readonly userNames = new Map<string, string>();

  async createPrediction(input: {
    id: string;
    matchId: string;
    cycle: number;
    innings: 1 | 2;
    overNum: number;
    userId: string;
    userName: string;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    const key = `${input.matchId}:${input.cycle}:${input.innings}:${input.overNum}:${input.userId}`;
    if (this.uniqueKeys.has(key)) {
      throw new Error("DUPLICATE_PREDICTION");
    }
    this.uniqueKeys.add(key);
    this.userNames.set(input.userId, input.userName);

    const record: PredictionRecord = {
      id: input.id,
      matchId: input.matchId,
      cycle: input.cycle,
      innings: input.innings,
      overNum: input.overNum,
      userId: input.userId,
      userName: input.userName,
      bucket: input.bucket,
      pointsAwarded: null,
      createdAt: new Date().toISOString(),
    };
    this.records.push(record);
    return { ...record };
  }

  async getUnscoredForOver(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    overNum: number
  ): Promise<PredictionRecord[]> {
    return this.records
      .filter(
        (r) =>
          r.matchId === matchId &&
          r.cycle === cycle &&
          r.innings === innings &&
          r.overNum === overNum &&
          r.pointsAwarded === null
      )
      .map((r) => ({ ...r }));
  }

  async setPoints(predictionId: string, points: number): Promise<void> {
    const found = this.records.find((r) => r.id === predictionId);
    if (found) found.pointsAwarded = points;
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const map = new Map<string, LeaderboardEntry>();
    for (const r of this.records) {
      if (r.matchId !== matchId) continue;
      let entry = map.get(r.userId);
      if (!entry) {
        entry = {
          userId: r.userId,
          name: r.userName ?? this.userNames.get(r.userId) ?? "Fan",
          points: 0,
          exactHits: 0,
          totalPredictions: 0,
        };
        map.set(r.userId, entry);
      }
      entry.totalPredictions += 1;
      if (r.pointsAwarded !== null) {
        entry.points += r.pointsAwarded;
        if (r.pointsAwarded === 10) entry.exactHits += 1;
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.points - a.points || b.exactHits - a.exactHits || a.name.localeCompare(b.name)
    );
  }
}

export class PgPredictionStore implements PredictionStore {
  constructor(private readonly pool: Pool) {}

  async createPrediction(input: {
    id: string;
    matchId: string;
    cycle: number;
    innings: 1 | 2;
    overNum: number;
    userId: string;
    userName: string;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    try {
      const result = await this.pool.query(
        `INSERT INTO predictions (id, match_id, cycle, innings, over_num, user_id, bucket)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, match_id, cycle, innings, over_num, user_id, bucket, points_awarded, created_at`,
        [input.id, input.matchId, input.cycle, input.innings, input.overNum, input.userId, input.bucket]
      );
      const row = result.rows[0];
      return {
        id: String(row.id),
        matchId: String(row.match_id),
        cycle: Number(row.cycle),
        innings: Number(row.innings) === 2 ? 2 : 1,
        overNum: Number(row.over_num),
        userId: String(row.user_id),
        userName: input.userName,
        bucket: row.bucket as PredictionBucket,
        pointsAwarded: row.points_awarded === null ? null : Number(row.points_awarded),
        createdAt: new Date(String(row.created_at)).toISOString(),
      };
    } catch (err: unknown) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: string }).code === "23505"
      ) {
        throw new Error("DUPLICATE_PREDICTION");
      }
      throw err;
    }
  }

  async getUnscoredForOver(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    overNum: number
  ): Promise<PredictionRecord[]> {
    const result = await this.pool.query(
      `SELECT id, match_id, cycle, innings, over_num, user_id, bucket, points_awarded, created_at
       FROM predictions
       WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_num = $4 AND points_awarded IS NULL`,
      [matchId, cycle, innings, overNum]
    );
    return result.rows.map((row) => ({
      id: String(row.id),
      matchId: String(row.match_id),
      cycle: Number(row.cycle),
      innings: Number(row.innings) === 2 ? 2 : 1,
      overNum: Number(row.over_num),
      userId: String(row.user_id),
      bucket: row.bucket as PredictionBucket,
      pointsAwarded: row.points_awarded === null ? null : Number(row.points_awarded),
      createdAt: new Date(String(row.created_at)).toISOString(),
    }));
  }

  async setPoints(predictionId: string, points: number): Promise<void> {
    await this.pool.query(
      `UPDATE predictions SET points_awarded = $2 WHERE id = $1`,
      [predictionId, points]
    );
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const result = await this.pool.query(
      `SELECT u.id AS user_id,
              u.name AS name,
              COALESCE(SUM(p.points_awarded), 0)::int AS points,
              COUNT(*) FILTER (WHERE p.points_awarded = 10)::int AS exact_hits,
              COUNT(*)::int AS total_predictions
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1
       GROUP BY u.id, u.name
       ORDER BY points DESC, exact_hits DESC, u.name ASC
       LIMIT 50`,
      [matchId]
    );
    return result.rows.map((row) => ({
      userId: String(row.user_id),
      name: String(row.name),
      points: Number(row.points),
      exactHits: Number(row.exact_hits),
      totalPredictions: Number(row.total_predictions),
    }));
  }
}
