import { Pool } from "pg";
import { BallRecord, ExtraType, MatchState, MatchStatus, MatchStore, NewBallInput } from "./types";

const DEFAULT_DEMO_MATCH: MatchState = {
  id: "demo",
  title: "IND vs AUS — Demo T5",
  teamA: "India",
  teamB: "Australia",
  oversPerInnings: 5,
  currentCycle: 1,
  currentInnings: 1,
  status: "live",
  nextSeq: 1,
  updatedAt: new Date().toISOString(),
};

function mapMatchRow(row: Record<string, unknown>): MatchState {
  return {
    id: String(row.id),
    title: String(row.title),
    teamA: String(row.team_a),
    teamB: String(row.team_b),
    oversPerInnings: Number(row.overs_per_innings),
    currentCycle: Number(row.current_cycle),
    currentInnings: Number(row.current_innings) === 2 ? 2 : 1,
    status: row.status === "completed" ? "completed" : "live",
    nextSeq: Number(row.next_seq),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapBallRow(row: Record<string, unknown>): BallRecord {
  return {
    matchId: String(row.match_id),
    cycle: Number(row.cycle),
    seq: Number(row.seq),
    innings: Number(row.innings) === 2 ? 2 : 1,
    overNum: Number(row.over_num),
    ballInOver: Number(row.ball_in_over),
    isLegal: Boolean(row.is_legal),
    runsBatter: Number(row.runs_batter),
    extras: Number(row.extras),
    totalRuns: Number(row.total_runs),
    extraType: (row.extra_type as ExtraType) ?? null,
    isWicket: Boolean(row.is_wicket),
    wicketType: row.wicket_type ? String(row.wicket_type) : null,
    batter: String(row.batter),
    bowler: String(row.bowler),
    commentary: row.commentary ? String(row.commentary) : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

export class InMemoryMatchStore implements MatchStore {
  private readonly matches = new Map<string, MatchState>();
  private readonly balls = new Map<string, BallRecord[]>();

  constructor(seedDemo = true) {
    if (seedDemo) {
      this.matches.set("demo", { ...DEFAULT_DEMO_MATCH, updatedAt: new Date().toISOString() });
      this.balls.set("demo", []);
    }
  }

  async listMatches(): Promise<MatchState[]> {
    return Array.from(this.matches.values()).map((m) => ({ ...m }));
  }

  async getMatch(matchId: string): Promise<MatchState | null> {
    const match = this.matches.get(matchId);
    return match ? { ...match } : null;
  }

  async getBallsSince(matchId: string, sinceSeq: number): Promise<BallRecord[]> {
    const list = this.balls.get(matchId) ?? [];
    return list
      .filter((b) => b.seq > sinceSeq)
      .sort((a, b) => a.seq - b.seq)
      .map((b) => ({ ...b }));
  }

  async getCycleBalls(matchId: string, cycle: number): Promise<BallRecord[]> {
    const list = this.balls.get(matchId) ?? [];
    return list
      .filter((b) => b.cycle === cycle)
      .sort((a, b) => a.seq - b.seq)
      .map((b) => ({ ...b }));
  }

  async appendBall(
    matchId: string,
    input: NewBallInput
  ): Promise<{ ball: BallRecord; match: MatchState }> {
    const match = this.matches.get(matchId);
    if (!match) throw new Error(`MATCH_NOT_FOUND:${matchId}`);

    const seq = match.nextSeq;
    match.nextSeq += 1;
    match.updatedAt = new Date().toISOString();

    const ball: BallRecord = {
      matchId,
      cycle: match.currentCycle,
      seq,
      innings: input.innings,
      overNum: input.overNum,
      ballInOver: input.ballInOver,
      isLegal: input.isLegal,
      runsBatter: input.runsBatter,
      extras: input.extras,
      totalRuns: input.runsBatter + input.extras,
      extraType: input.extraType,
      isWicket: input.isWicket,
      wicketType: input.wicketType,
      batter: input.batter,
      bowler: input.bowler,
      commentary: input.commentary ?? null,
      createdAt: new Date().toISOString(),
    };

    const list = this.balls.get(matchId) ?? [];
    list.push(ball);
    this.balls.set(matchId, list);

    return { ball: { ...ball }, match: { ...match } };
  }

  async advanceMatchState(
    matchId: string,
    update: { currentCycle: number; currentInnings: 1 | 2; status: MatchStatus }
  ): Promise<MatchState> {
    const match = this.matches.get(matchId);
    if (!match) throw new Error(`MATCH_NOT_FOUND:${matchId}`);

    match.currentCycle = update.currentCycle;
    match.currentInnings = update.currentInnings;
    match.status = update.status;
    match.updatedAt = new Date().toISOString();
    return { ...match };
  }

  async pruneOldCycles(matchId: string, keepLatestCycles: number): Promise<number> {
    const match = this.matches.get(matchId);
    if (!match) return 0;
    const minCycleToKeep = match.currentCycle - keepLatestCycles + 1;
    const list = this.balls.get(matchId) ?? [];
    const kept = list.filter((b) => b.cycle >= minCycleToKeep);
    const removed = list.length - kept.length;
    this.balls.set(matchId, kept);
    return removed;
  }
}

export class PgMatchStore implements MatchStore {
  constructor(private readonly pool: Pool) {}

  async listMatches(): Promise<MatchState[]> {
    const result = await this.pool.query(
      `SELECT id, title, team_a, team_b, overs_per_innings, current_cycle, current_innings, status, next_seq, updated_at
       FROM matches ORDER BY id ASC`
    );
    return result.rows.map(mapMatchRow);
  }

  async getMatch(matchId: string): Promise<MatchState | null> {
    const result = await this.pool.query(
      `SELECT id, title, team_a, team_b, overs_per_innings, current_cycle, current_innings, status, next_seq, updated_at
       FROM matches WHERE id = $1`,
      [matchId]
    );
    if (result.rows.length === 0) return null;
    return mapMatchRow(result.rows[0]);
  }

  async getBallsSince(matchId: string, sinceSeq: number): Promise<BallRecord[]> {
    const result = await this.pool.query(
      `SELECT match_id, cycle, seq, innings, over_num, ball_in_over, is_legal,
              runs_batter, extras, total_runs, extra_type, is_wicket, wicket_type,
              batter, bowler, commentary, created_at
       FROM balls
       WHERE match_id = $1 AND seq > $2
       ORDER BY seq ASC`,
      [matchId, sinceSeq]
    );
    return result.rows.map(mapBallRow);
  }

  async getCycleBalls(matchId: string, cycle: number): Promise<BallRecord[]> {
    const result = await this.pool.query(
      `SELECT match_id, cycle, seq, innings, over_num, ball_in_over, is_legal,
              runs_batter, extras, total_runs, extra_type, is_wicket, wicket_type,
              batter, bowler, commentary, created_at
       FROM balls
       WHERE match_id = $1 AND cycle = $2
       ORDER BY seq ASC`,
      [matchId, cycle]
    );
    return result.rows.map(mapBallRow);
  }

  async appendBall(
    matchId: string,
    input: NewBallInput
  ): Promise<{ ball: BallRecord; match: MatchState }> {
    const maxAttempts = 2;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        const matchResult = await client.query(
          `UPDATE matches
           SET next_seq = next_seq + 1, updated_at = NOW()
           WHERE id = $1
           RETURNING id, title, team_a, team_b, overs_per_innings, current_cycle, current_innings, status, next_seq, updated_at`,
          [matchId]
        );
        if (matchResult.rows.length === 0) {
          throw new Error(`MATCH_NOT_FOUND:${matchId}`);
        }
        const match = mapMatchRow(matchResult.rows[0]);
        const seq = match.nextSeq - 1;
        const totalRuns = input.runsBatter + input.extras;

        const ballResult = await client.query(
          `INSERT INTO balls (
             match_id, cycle, seq, innings, over_num, ball_in_over, is_legal,
             runs_batter, extras, total_runs, extra_type, is_wicket, wicket_type,
             batter, bowler, commentary
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
           RETURNING match_id, cycle, seq, innings, over_num, ball_in_over, is_legal,
                     runs_batter, extras, total_runs, extra_type, is_wicket, wicket_type,
                     batter, bowler, commentary, created_at`,
          [
            matchId,
            match.currentCycle,
            seq,
            input.innings,
            input.overNum,
            input.ballInOver,
            input.isLegal,
            input.runsBatter,
            input.extras,
            totalRuns,
            input.extraType,
            input.isWicket,
            input.wicketType,
            input.batter,
            input.bowler,
            input.commentary ?? null,
          ]
        );
        await client.query("COMMIT");
        return { ball: mapBallRow(ballResult.rows[0]), match };
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        lastError = err;
        if (err instanceof Error && err.message.startsWith("MATCH_NOT_FOUND:")) {
          throw err;
        }
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 150));
        }
      } finally {
        client.release();
      }
    }

    throw lastError;
  }

  async advanceMatchState(
    matchId: string,
    update: { currentCycle: number; currentInnings: 1 | 2; status: MatchStatus }
  ): Promise<MatchState> {
    const result = await this.pool.query(
      `UPDATE matches
       SET current_cycle = $2, current_innings = $3, status = $4, updated_at = NOW()
       WHERE id = $1
       RETURNING id, title, team_a, team_b, overs_per_innings, current_cycle, current_innings, status, next_seq, updated_at`,
      [matchId, update.currentCycle, update.currentInnings, update.status]
    );
    if (result.rows.length === 0) throw new Error(`MATCH_NOT_FOUND:${matchId}`);
    return mapMatchRow(result.rows[0]);
  }

  async pruneOldCycles(matchId: string, keepLatestCycles: number): Promise<number> {
    const match = await this.getMatch(matchId);
    if (!match) return 0;
    const minCycleToKeep = match.currentCycle - keepLatestCycles + 1;
    const batchSize = 200;
    let totalDeleted = 0;

    // Delete old demo cycle rows in small batches to avoid long Postgres locks
    while (true) {
      const result = await this.pool.query(
        `DELETE FROM balls
         WHERE id IN (
           SELECT id FROM balls
           WHERE match_id = $1 AND cycle < $2
           LIMIT $3
         )`,
        [matchId, minCycleToKeep, batchSize]
      );
      const count = result.rowCount ?? 0;
      totalDeleted += count;
      if (count < batchSize) break;
    }

    return totalDeleted;
  }
}
