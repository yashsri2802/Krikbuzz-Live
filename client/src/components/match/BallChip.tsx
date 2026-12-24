import { BallRecord } from "../../lib/types";

export function getBallChipProps(ball: BallRecord): { label: string; bg: string; fg: string } {
  if (ball.isWicket) return { label: "W", bg: "var(--chip-w-bg)", fg: "var(--chip-w-fg)" };
  if (ball.extraType === "wide") return { label: "wd", bg: "var(--chip-ex-bg)", fg: "var(--chip-ex-fg)" };
  if (ball.extraType === "noball") return { label: "nb", bg: "var(--chip-ex-bg)", fg: "var(--chip-ex-fg)" };
  if (ball.runsBatter === 6) return { label: "6", bg: "var(--chip-6-bg)", fg: "var(--chip-6-fg)" };
  if (ball.runsBatter === 4) return { label: "4", bg: "var(--chip-4-bg)", fg: "var(--chip-4-fg)" };
  if (ball.runsBatter === 2) return { label: "2", bg: "var(--chip-2-bg)", fg: "var(--chip-2-fg)" };
  if (ball.runsBatter === 1) return { label: "1", bg: "var(--chip-1-bg)", fg: "var(--chip-1-fg)" };
  return { label: String(ball.totalRuns), bg: "var(--chip-0-bg)", fg: "var(--chip-0-fg)" };
}

export function BallChip({ ball }: { ball: BallRecord }) {
  const { label, bg, fg } = getBallChipProps(ball);
  return (
    <span
      title={`Seq ${ball.seq}: ${ball.commentary ?? ""}`}
      style={{ backgroundColor: bg, color: fg }}
      className="inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-2 text-xs font-bold shadow-xs"
    >
      {label}
    </span>
  );
}
