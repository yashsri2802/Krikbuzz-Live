import { PredictionBucket, VALID_BUCKETS } from "./types";

export function isValidBucket(value: unknown): value is PredictionBucket {
  return typeof value === "string" && VALID_BUCKETS.includes(value as PredictionBucket);
}

export function runsToBucket(runsInOver: number): PredictionBucket {
  if (runsInOver <= 5) return "0-5";
  if (runsInOver <= 10) return "6-10";
  return "11+";
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actual = runsToBucket(actualRuns);
  if (predicted === actual) return 10;

  const predIdx = VALID_BUCKETS.indexOf(predicted);
  const actualIdx = VALID_BUCKETS.indexOf(actual);
  if (Math.abs(predIdx - actualIdx) === 1) return 3;

  return 0;
}

export function isOverLocked(params: {
  currentInnings: 1 | 2;
  targetInnings: 1 | 2;
  targetOver: number;
  currentOverBallsCount: number;
  currentOverNum: number;
}): boolean {
  const { currentInnings, targetInnings, targetOver, currentOverBallsCount, currentOverNum } = params;
  if (targetInnings < currentInnings) return true;
  if (targetInnings > currentInnings) return false;

  // Same innings: any over before currentOverNum is locked
  if (targetOver < currentOverNum) return true;
  // Current over is locked once at least one ball (legal or extra) has been bowled in it
  if (targetOver === currentOverNum && currentOverBallsCount > 0) return true;
  return false;
}
