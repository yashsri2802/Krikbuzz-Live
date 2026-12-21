export type MatchStatus = "live" | "completed";
export type ExtraType = "wide" | "noball" | "bye" | "legbye" | null;

export interface MatchState {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  oversPerInnings: number;
  currentCycle: number;
  currentInnings: 1 | 2;
  status: MatchStatus;
  nextSeq: number;
  updatedAt: string;
}

export interface BallRecord {
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  overNum: number;
  ballInOver: number;
  isLegal: boolean;
  runsBatter: number;
  extras: number;
  totalRuns: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary: string | null;
  createdAt: string;
}

export interface NewBallInput {
  innings: 1 | 2;
  overNum: number;
  ballInOver: number;
  isLegal: boolean;
  runsBatter: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary?: string | null;
}

export interface InningsScoreboard {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  currentOver: number;
}

export interface Scoreboard {
  matchId: string;
  cycle: number;
  currentInnings: 1 | 2;
  latestSeq: number;
  innings1: InningsScoreboard;
  innings2: InningsScoreboard;
  target: number | null;
  lastBall: BallRecord | null;
}

export interface MatchStore {
  listMatches(): Promise<MatchState[]>;
  getMatch(matchId: string): Promise<MatchState | null>;
  getBallsSince(matchId: string, sinceSeq: number): Promise<BallRecord[]>;
  getCycleBalls(matchId: string, cycle: number): Promise<BallRecord[]>;
  appendBall(matchId: string, input: NewBallInput): Promise<{ ball: BallRecord; match: MatchState }>;
  advanceMatchState(
    matchId: string,
    update: { currentCycle: number; currentInnings: 1 | 2; status: MatchStatus }
  ): Promise<MatchState>;
  pruneOldCycles(matchId: string, keepLatestCycles: number): Promise<number>;
}
