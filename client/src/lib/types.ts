export interface User {
  id: string;
  email: string;
  name: string;
  role: "fan" | "admin";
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
  extraType: "wide" | "noball" | "bye" | "legbye" | null;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary: string | null;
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
}

export interface MatchSummary {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  oversPerInnings: number;
  currentCycle: number;
  currentInnings: 1 | 2;
  scoreboard: Scoreboard;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  totalPredictions: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface InningsSummary {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  summary: string;
  highlights: [string, string, string];
  createdAt: string;
}

export interface AskResponse {
  answer: string;
  intent: string;
  refused: boolean;
}

export type Bucket = "0-5" | "6-10" | "11+";
export type ConnectionState = "connecting" | "live" | "reconnecting" | "offline";
