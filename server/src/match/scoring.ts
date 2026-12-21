import { BallRecord, InningsScoreboard, MatchState, Scoreboard } from "./types";

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${completedOvers}.${balls}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls === 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function computeInningsScoreboard(
  balls: BallRecord[],
  innings: 1 | 2,
  battingTeam: string,
  bowlingTeam: string
): InningsScoreboard {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const b of balls) {
    if (b.innings !== innings) continue;
    runs += b.totalRuns;
    if (b.isWicket) wickets += 1;
    if (b.isLegal) legalBalls += 1;
  }

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    currentOver: Math.floor(legalBalls / 6) + 1,
  };
}

export function computeScoreboard(match: MatchState, cycleBalls: BallRecord[]): Scoreboard {
  const innings1 = computeInningsScoreboard(cycleBalls, 1, match.teamA, match.teamB);
  const innings2 = computeInningsScoreboard(cycleBalls, 2, match.teamB, match.teamA);

  const lastBall =
    cycleBalls.length > 0
      ? cycleBalls.reduce((max, cur) => (cur.seq > max.seq ? cur : max))
      : null;

  const target = match.currentInnings === 2 ? innings1.runs + 1 : null;

  return {
    matchId: match.id,
    cycle: match.currentCycle,
    currentInnings: match.currentInnings,
    latestSeq: Math.max(match.nextSeq - 1, 0),
    innings1,
    innings2,
    target,
    lastBall,
  };
}

export function isInningsComplete(
  inningsBalls: BallRecord[],
  oversPerInnings: number,
  target: number | null = null
): boolean {
  let legalBalls = 0;
  let wickets = 0;
  let runs = 0;

  for (const b of inningsBalls) {
    runs += b.totalRuns;
    if (b.isLegal) legalBalls += 1;
    if (b.isWicket) wickets += 1;
  }

  if (wickets >= 10) return true;
  if (legalBalls >= oversPerInnings * 6) return true;
  if (target !== null && runs >= target) return true;
  return false;
}
