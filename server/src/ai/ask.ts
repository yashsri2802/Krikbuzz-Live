import { computeScoreboard, formatOvers } from "../match/scoring";
import { BallRecord, MatchState } from "../match/types";
import { LlmClient } from "./llm";

export type AskIntent =
  | "top_scorer"
  | "top_bowler"
  | "score"
  | "run_rate"
  | "wickets"
  | "boundaries"
  | "extras"
  | "last_ball"
  | "unsupported";

export interface AskResult {
  answer: string;
  intent: AskIntent;
  refused: boolean;
}

const VALID_INTENTS: AskIntent[] = [
  "top_scorer",
  "top_bowler",
  "score",
  "run_rate",
  "wickets",
  "boundaries",
  "extras",
  "last_ball",
  "unsupported",
];

const UNSUPPORTED_PATTERNS = [
  /\b(career|history|historical|all[- ]time|last\s+year|previous\s+series|world\s+cup|ipl|odi|test\s+match)\b/i,
  /\b(weather|pitch\s+report|toss|umpire|stadium|crowd|ticket|salary|age|wife|born|coach|ranking)\b/i,
  /\b(who\s+will\s+win|predict|forecast|chance\s+of|odds|next\s+match|future)\b/i,
];

function classifyByKeywords(question: string): AskIntent {
  const q = question.toLowerCase();
  if (UNSUPPORTED_PATTERNS.some((p) => p.test(q))) return "unsupported";
  if (/\b(top\s*scorer|highest\s*scorer|most\s*runs|leading\s*run|best\s*batter|best\s*batsman)\b/.test(q)) {
    return "top_scorer";
  }
  if (/\b(top\s*bowler|most\s*wickets|leading\s*wicket|best\s*bowler|highest\s*wickets)\b/.test(q)) {
    return "top_bowler";
  }
  if (/\b(run\s*rate|crr|scoring\s*rate)\b/.test(q)) return "run_rate";
  if (/\b(fours?|sixes?|boundar(?:y|ies)?)\b/.test(q)) return "boundaries";
  if (/\b(extra|wide|no[- ]?ball|wides|noballs)\b/.test(q)) return "extras";
  if (/\b(last\s*ball|latest\s*ball|recent\s*ball|previous\s*ball)\b/.test(q)) return "last_ball";
  if (/\b(how\s*many\s*wickets|wickets\s*fallen|wickets\s*lost|outs?)\b/.test(q)) return "wickets";
  if (/\b(score|runs|overs|total|how\s*many\s*runs|target|match\s*status)\b/.test(q)) return "score";
  return "unsupported";
}

async function classifyIntent(question: string, llm?: LlmClient | null): Promise<AskIntent> {
  // Hard refusal guardrail first so out-of-scope questions never slip through
  if (UNSUPPORTED_PATTERNS.some((p) => p.test(question))) {
    return "unsupported";
  }

  const keywordIntent = classifyByKeywords(question);
  if (keywordIntent !== "unsupported") {
    return keywordIntent;
  }

  if (llm) {
    const raw = await llm.complete(
      `Classify the user's cricket match question into EXACTLY ONE intent word from: ${VALID_INTENTS.join(", ")}. If the question asks about anything outside current live match ball-by-ball stats (career stats, weather, future predictions, toss, rankings, unrelated topics), reply "unsupported". Reply with ONLY the single intent word.`,
      question.slice(0, 200),
      16
    );
    const cleaned = raw?.trim().toLowerCase().replace(/[^a-z_]/g, "") as AskIntent | undefined;
    if (cleaned && VALID_INTENTS.includes(cleaned)) {
      return cleaned;
    }
  }

  return "unsupported";
}

export async function answerMatchQuestion(
  question: string,
  match: MatchState,
  cycleBalls: BallRecord[],
  llm?: LlmClient | null
): Promise<AskResult> {
  const trimmed = question.trim();
  if (!trimmed) {
    return {
      answer: "Please ask a question about the current match.",
      intent: "unsupported",
      refused: true,
    };
  }

  const intent = await classifyIntent(trimmed, llm);

  if (intent === "unsupported") {
    return {
      answer:
        "I can only answer questions about the current match data stored in Krikbuzz Live (score, run rate, wickets, top scorer, top bowler, boundaries, extras, or last ball).",
      intent: "unsupported",
      refused: true,
    };
  }

  if (cycleBalls.length === 0) {
    return {
      answer: "No balls have been bowled in the current cycle yet, so there are no stats available.",
      intent,
      refused: true,
    };
  }

  const board = computeScoreboard(match, cycleBalls);
  const currentInn = board.currentInnings === 2 ? board.innings2 : board.innings1;

  switch (intent) {
    case "score": {
      const targetNote = board.target ? ` Target is ${board.target}.` : "";
      return {
        intent,
        refused: false,
        answer: `${currentInn.battingTeam} are ${currentInn.runs}/${currentInn.wickets} in ${currentInn.overs} overs (Innings ${board.currentInnings}, Cycle ${board.cycle}).${targetNote}`,
      };
    }

    case "run_rate": {
      return {
        intent,
        refused: false,
        answer: `${currentInn.battingTeam}'s current run rate is ${currentInn.runRate.toFixed(2)} runs per over (${currentInn.runs} runs in ${currentInn.overs} overs).`,
      };
    }

    case "wickets": {
      return {
        intent,
        refused: false,
        answer: `${currentInn.battingTeam} have lost ${currentInn.wickets} wicket${currentInn.wickets === 1 ? "" : "s"} in ${currentInn.overs} overs.`,
      };
    }

    case "top_scorer": {
      const runsByBatter = new Map<string, { runs: number; balls: number }>();
      for (const b of cycleBalls) {
        const entry = runsByBatter.get(b.batter) ?? { runs: 0, balls: 0 };
        entry.runs += b.runsBatter;
        if (b.isLegal) entry.balls += 1;
        runsByBatter.set(b.batter, entry);
      }
      const sorted = Array.from(runsByBatter.entries()).sort((a, b) => b[1].runs - a[1].runs);
      const [topName, stats] = sorted[0];
      return {
        intent,
        refused: false,
        answer: `The top scorer in this match (Cycle ${board.cycle}) is ${topName} with ${stats.runs} run${stats.runs === 1 ? "" : "s"} off ${stats.balls} legal ball${stats.balls === 1 ? "" : "s"}.`,
      };
    }

    case "top_bowler": {
      const wicketsByBowler = new Map<string, number>();
      const runsByBowler = new Map<string, number>();
      for (const b of cycleBalls) {
        runsByBowler.set(b.bowler, (runsByBowler.get(b.bowler) ?? 0) + b.totalRuns);
        if (b.isWicket) {
          wicketsByBowler.set(b.bowler, (wicketsByBowler.get(b.bowler) ?? 0) + 1);
        }
      }
      const sorted = Array.from(wicketsByBowler.entries()).sort(
        (a, b) => b[1] - a[1] || (runsByBowler.get(a[0]) ?? 0) - (runsByBowler.get(b[0]) ?? 0)
      );
      if (sorted.length === 0) {
        return {
          intent,
          refused: false,
          answer: `No wickets have fallen yet in Cycle ${board.cycle}.`,
        };
      }
      const [bowler, wkts] = sorted[0];
      const conceded = runsByBowler.get(bowler) ?? 0;
      return {
        intent,
        refused: false,
        answer: `The top bowler in Cycle ${board.cycle} is ${bowler} with ${wkts} wicket${wkts === 1 ? "" : "s"} (conceded ${conceded} runs).`,
      };
    }

    case "boundaries": {
      let fours = 0;
      let sixes = 0;
      for (const b of cycleBalls) {
        if (b.runsBatter === 4) fours += 1;
        if (b.runsBatter === 6) sixes += 1;
      }
      return {
        intent,
        refused: false,
        answer: `So far in Cycle ${board.cycle}, there have been ${fours} four${fours === 1 ? "" : "s"} and ${sixes} six${sixes === 1 ? "" : "es"} (${fours + sixes} total boundaries).`,
      };
    }

    case "extras": {
      let wides = 0;
      let noBalls = 0;
      let totalExtras = 0;
      for (const b of cycleBalls) {
        totalExtras += b.extras;
        if (b.extraType === "wide") wides += 1;
        if (b.extraType === "noball") noBalls += 1;
      }
      return {
        intent,
        refused: false,
        answer: `Total extras in Cycle ${board.cycle}: ${totalExtras} (${wides} wide${wides === 1 ? "" : "s"}, ${noBalls} no-ball${noBalls === 1 ? "" : "s"}).`,
      };
    }

    case "last_ball": {
      const last = board.lastBall!;
      const overLabel = formatOvers((last.overNum - 1) * 6 + last.ballInOver);
      return {
        intent,
        refused: false,
        answer: `Last ball (${overLabel}, seq ${last.seq}): ${last.bowler} to ${last.batter} — ${last.commentary ?? `${last.totalRuns} run(s)`}`,
      };
    }
  }
}
