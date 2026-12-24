import { computeScoreboard, isInningsComplete } from "./scoring";
import { BallRecord, ExtraType, MatchState, MatchStore, NewBallInput, Scoreboard } from "./types";

const TEAM_A_BATTERS = ["R. Sharma", "S. Gill", "V. Kohli", "S. Yadav", "H. Pandya", "R. Jadeja"];
const TEAM_B_BATTERS = ["T. Head", "M. Marsh", "S. Smith", "G. Maxwell", "M. Stoinis", "T. David"];
const TEAM_A_BOWLERS = ["J. Bumrah", "M. Shami", "K. Yadav", "A. Singh", "H. Pandya"];
const TEAM_B_BOWLERS = ["M. Starc", "P. Cummins", "J. Hazlewood", "A. Zampa", "G. Maxwell"];

const WICKET_TYPES = ["caught", "bowled", "lbw", "run out"];

export interface SimulatorEvents {
  onBall?: (ball: BallRecord, match: MatchState, scoreboard: Scoreboard) => void;
  onInningsComplete?: (matchId: string, cycle: number, innings: 1 | 2) => void;
  onOverComplete?: (matchId: string, cycle: number, innings: 1 | 2, overNum: number) => void;
}

function defaultCommentary(ball: {
  runsBatter: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
}): string {
  if (ball.isWicket) {
    return `WICKET! ${ball.batter} is out (${ball.wicketType ?? "caught"}) off ${ball.bowler}!`;
  }
  if (ball.extraType === "wide") return `Wide ball from ${ball.bowler}, 1 extra run.`;
  if (ball.extraType === "noball") return `No ball from ${ball.bowler}! Free hit coming up.`;
  if (ball.runsBatter === 6) return `SIX! ${ball.batter} launches ${ball.bowler} into the stands!`;
  if (ball.runsBatter === 4) return `FOUR! Crisp shot by ${ball.batter} off ${ball.bowler}.`;
  if (ball.runsBatter === 0) return `Dot ball. Good length from ${ball.bowler} to ${ball.batter}.`;
  return `${ball.batter} takes ${ball.runsBatter} run${ball.runsBatter > 1 ? "s" : ""} off ${ball.bowler}.`;
}

export class BallSimulator {
  private timers = new Map<string, NodeJS.Timeout>();
  private watchdogs = new Map<string, NodeJS.Timeout>();
  private inFlight = new Set<string>();
  private lastBallAt = new Map<string, number>();
  private rngIndex = 0;

  constructor(
    private readonly store: MatchStore,
    private readonly events: SimulatorEvents = {},
    private readonly keepLatestCycles = 2
  ) {}

  private pickOutcome(): {
    runsBatter: number;
    extras: number;
    extraType: ExtraType;
    isLegal: boolean;
    isWicket: boolean;
    wicketType: string | null;
  } {
    const roll = Math.random();
    if (roll < 0.06) {
      return { runsBatter: 0, extras: 1, extraType: "wide", isLegal: false, isWicket: false, wicketType: null };
    }
    if (roll < 0.09) {
      return { runsBatter: 0, extras: 1, extraType: "noball", isLegal: false, isWicket: false, wicketType: null };
    }
    if (roll < 0.16) {
      const wicketType = WICKET_TYPES[this.rngIndex % WICKET_TYPES.length];
      this.rngIndex += 1;
      return { runsBatter: 0, extras: 0, extraType: null, isLegal: true, isWicket: true, wicketType };
    }
    if (roll < 0.34) return { runsBatter: 0, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
    if (roll < 0.62) return { runsBatter: 1, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
    if (roll < 0.78) return { runsBatter: 2, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
    if (roll < 0.91) return { runsBatter: 4, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
    return { runsBatter: 6, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null };
  }

  async simulateNextBall(matchId: string): Promise<{ ball: BallRecord; match: MatchState }> {
    const match = await this.store.getMatch(matchId);
    if (!match) throw new Error(`MATCH_NOT_FOUND:${matchId}`);

    const cycleBalls = await this.store.getCycleBalls(matchId, match.currentCycle);
    const inningsBalls = cycleBalls.filter((b) => b.innings === match.currentInnings);

    const legalBallsSoFar = inningsBalls.filter((b) => b.isLegal).length;
    const wicketsSoFar = inningsBalls.filter((b) => b.isWicket).length;
    const overNum = Math.floor(legalBallsSoFar / 6) + 1;
    const ballInOver = (legalBallsSoFar % 6) + 1;

    const batters = match.currentInnings === 1 ? TEAM_A_BATTERS : TEAM_B_BATTERS;
    const bowlers = match.currentInnings === 1 ? TEAM_B_BOWLERS : TEAM_A_BOWLERS;

    const outcome = this.pickOutcome();
    const batter = batters[wicketsSoFar % batters.length];
    const bowler = bowlers[(overNum - 1) % bowlers.length];

    const input: NewBallInput = {
      innings: match.currentInnings,
      overNum,
      ballInOver,
      isLegal: outcome.isLegal,
      runsBatter: outcome.runsBatter,
      extras: outcome.extras,
      extraType: outcome.extraType,
      isWicket: outcome.isWicket,
      wicketType: outcome.wicketType,
      batter,
      bowler,
      commentary: defaultCommentary({ ...outcome, batter, bowler }),
    };

    const { ball, match: updatedMatch } = await this.store.appendBall(matchId, input);
    const updatedCycleBalls = [...cycleBalls, ball];
    const allInningsBalls = [...inningsBalls, ball];
    const scoreboard = computeScoreboard(updatedMatch, updatedCycleBalls);

    // Publish the ball immediately after persistence — no extra DB queries or AI awaits
    this.lastBallAt.set(matchId, Date.now());
    try {
      this.events.onBall?.(ball, updatedMatch, scoreboard);
    } catch (err) {
      console.error(`onBall listener error for ${matchId}:`, err);
    }

    const target =
      updatedMatch.currentInnings === 2
        ? cycleBalls.filter((b) => b.innings === 1).reduce((s, b) => s + b.totalRuns, 0) + 1
        : null;

    const newLegalCount = allInningsBalls.filter((b) => b.isLegal).length;
    if (outcome.isLegal && newLegalCount % 6 === 0) {
      this.events.onOverComplete?.(matchId, updatedMatch.currentCycle, updatedMatch.currentInnings, overNum);
    }

    let finalMatch = updatedMatch;
    if (isInningsComplete(allInningsBalls, updatedMatch.oversPerInnings, target)) {
      const finishedInnings = updatedMatch.currentInnings;
      const finishedCycle = updatedMatch.currentCycle;
      if (updatedMatch.currentInnings === 1) {
        finalMatch = await this.store.advanceMatchState(matchId, {
          currentCycle: updatedMatch.currentCycle,
          currentInnings: 2,
          status: "live",
        });
      } else {
        finalMatch = await this.store.advanceMatchState(matchId, {
          currentCycle: updatedMatch.currentCycle + 1,
          currentInnings: 1,
          status: "live",
        });
        await this.store.pruneOldCycles(matchId, this.keepLatestCycles);
      }
      this.events.onInningsComplete?.(matchId, finishedCycle, finishedInnings);
    }

    return { ball, match: finalMatch };
  }

  startLoop(matchId: string, intervalMs = 2500): void {
    if (this.timers.has(matchId)) return;
    this.lastBallAt.set(matchId, Date.now());

    const runTick = () => {
      if (this.inFlight.has(matchId)) return;
      this.inFlight.add(matchId);
      this.simulateNextBall(matchId)
        .catch((err) => {
          console.error(`Simulator tick skipped for ${matchId}:`, err);
        })
        .finally(() => {
          this.inFlight.delete(matchId);
        });
    };

    const timer = setInterval(runTick, intervalMs);
    this.timers.set(matchId, timer);

    // Watchdog restarts the loop if no ball succeeded for 15 seconds
    const watchdog = setInterval(() => {
      try {
        const last = this.lastBallAt.get(matchId) ?? 0;
        if (Date.now() - last > 15_000) {
          console.warn(`Simulator watchdog restarting stalled loop for ${matchId}`);
          this.inFlight.delete(matchId);
          this.stopLoop(matchId);
          this.startLoop(matchId, intervalMs);
        }
      } catch (err) {
        console.error(`Simulator watchdog error for ${matchId}:`, err);
      }
    }, 5000);
    this.watchdogs.set(matchId, watchdog);
  }

  stopLoop(matchId: string): void {
    const timer = this.timers.get(matchId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(matchId);
    }
    const watchdog = this.watchdogs.get(matchId);
    if (watchdog) {
      clearInterval(watchdog);
      this.watchdogs.delete(matchId);
    }
    this.inFlight.delete(matchId);
  }

  stopAll(): void {
    for (const timer of this.timers.values()) {
      clearInterval(timer);
    }
    this.timers.clear();
    for (const watchdog of this.watchdogs.values()) {
      clearInterval(watchdog);
    }
    this.watchdogs.clear();
    this.inFlight.clear();
  }
}
