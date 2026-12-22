export type PredictionBucket = "0-5" | "6-10" | "11+";

export const VALID_BUCKETS: PredictionBucket[] = ["0-5", "6-10", "11+"];

export interface PredictionRecord {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  overNum: number;
  userId: string;
  userName?: string;
  bucket: PredictionBucket;
  pointsAwarded: number | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  totalPredictions: number;
}

export interface PredictionStore {
  createPrediction(input: {
    id: string;
    matchId: string;
    cycle: number;
    innings: 1 | 2;
    overNum: number;
    userId: string;
    userName: string;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord>;
  getUnscoredForOver(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    overNum: number
  ): Promise<PredictionRecord[]>;
  setPoints(predictionId: string, points: number): Promise<void>;
  getLeaderboard(matchId: string): Promise<LeaderboardEntry[]>;
}
