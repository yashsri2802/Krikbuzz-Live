import { formatOvers } from "../match/scoring";
import { BallRecord } from "../match/types";
import { LlmClient } from "./llm";

export interface InningsSummary {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  summary: string;
  highlights: [string, string, string];
  createdAt: string;
}

function computeTopStats(balls: BallRecord[]) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  const batterRuns = new Map<string, number>();
  const bowlerWickets = new Map<string, number>();

  for (const b of balls) {
    runs += b.totalRuns;
    if (b.isLegal) legalBalls += 1;
    if (b.isWicket) {
      wickets += 1;
      bowlerWickets.set(b.bowler, (bowlerWickets.get(b.bowler) ?? 0) + 1);
    }
    if (b.runsBatter === 4) fours += 1;
    if (b.runsBatter === 6) sixes += 1;
    batterRuns.set(b.batter, (batterRuns.get(b.batter) ?? 0) + b.runsBatter);
  }

  const topBatter = Array.from(batterRuns.entries()).sort((a, b) => b[1] - a[1])[0] ?? null;
  const topBowler = Array.from(bowlerWickets.entries()).sort((a, b) => b[1] - a[1])[0] ?? null;

  return { runs, wickets, legalBalls, fours, sixes, topBatter, topBowler };
}

export async function generateInningsSummary(
  matchId: string,
  cycle: number,
  innings: 1 | 2,
  teamName: string,
  inningsBalls: BallRecord[],
  llm?: LlmClient | null
): Promise<InningsSummary> {
  const stats = computeTopStats(inningsBalls);
  const overs = formatOvers(stats.legalBalls);

  const deterministicHighlights: [string, string, string] = [
    `${teamName} posted ${stats.runs}/${stats.wickets} in ${overs} overs.`,
    stats.topBatter
      ? `Top scorer: ${stats.topBatter[0]} with ${stats.topBatter[1]} runs.`
      : `Total boundaries: ${stats.fours} fours and ${stats.sixes} sixes.`,
    stats.topBowler
      ? `Top bowler: ${stats.topBowler[0]} with ${stats.topBowler[1]} wicket${stats.topBowler[1] === 1 ? "" : "s"}.`
      : `Hit ${stats.fours} fours and ${stats.sixes} sixes across the innings.`,
  ];

  let summary = `${teamName} finished Innings ${innings} at ${stats.runs}/${stats.wickets} (${overs} overs).`;

  if (llm) {
    const prompt = JSON.stringify({
      team: teamName,
      innings,
      score: `${stats.runs}/${stats.wickets}`,
      overs,
      fours: stats.fours,
      sixes: stats.sixes,
      topBatter: stats.topBatter,
      topBowler: stats.topBowler,
    });
    const aiText = await llm.complete(
      "Write ONE concise cricket innings summary sentence using ONLY the provided numbers. Never invent any other stat.",
      prompt,
      90
    );
    if (aiText) summary = aiText;
  }

  return {
    matchId,
    cycle,
    innings,
    summary,
    highlights: deterministicHighlights,
    createdAt: new Date().toISOString(),
  };
}
