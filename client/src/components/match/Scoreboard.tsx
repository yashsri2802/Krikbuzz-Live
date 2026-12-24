import { memo } from "react";
import { BellIcon } from "../Icons";
import { Badge, Card, Skeleton, Toggle } from "../ui";
import { BallRecord, ConnectionState, InningsSummary, Scoreboard as ScoreboardData } from "../../lib/types";
import { BallChip } from "./BallChip";

interface ScoreboardProps {
  title: string;
  scoreboard: ScoreboardData | null;
  recentBalls: BallRecord[];
  status: ConnectionState;
  loading: boolean;
  alertsEnabled: boolean;
  onToggleAlerts: () => void;
  summary: InningsSummary | null;
}

export const Scoreboard = memo(function Scoreboard({
  title,
  scoreboard,
  recentBalls,
  status,
  loading,
  alertsEnabled,
  onToggleAlerts,
  summary,
}: ScoreboardProps) {
  const activeInn =
    scoreboard?.currentInnings === 2 ? scoreboard.innings2 : scoreboard?.innings1;

  const badgeTone =
    status === "live" ? "accent" : status === "offline" ? "neutral" : "warn";
  const badgeLabel =
    status === "live"
      ? "LIVE"
      : status === "reconnecting"
        ? "Reconnecting..."
        : status === "offline"
          ? "Offline"
          : "Connecting...";

  return (
    <div className="space-y-4">
      <Card glass padding="lg" aria-label="Live scoreboard">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {title}
            </span>
            <Badge tone={badgeTone} pulse={status === "live"}>
              {badgeLabel}
            </Badge>
          </div>

          <Toggle
            pressed={alertsEnabled}
            onToggle={onToggleAlerts}
            label={alertsEnabled ? "Disable wicket alerts" : "Enable wicket alerts"}
          >
            <BellIcon />
            <span>{alertsEnabled ? "Alerts ON" : "Wicket alerts"}</span>
          </Toggle>
        </div>

        {loading || !activeInn ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-10 w-52" />
            <Skeleton className="h-4 w-36" />
            <div className="flex gap-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-7 w-7 rounded-full" />
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  Cycle {scoreboard?.cycle} · Innings {scoreboard?.currentInnings}
                </p>
                <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl">
                  {activeInn.battingTeam}{" "}
                  <span className="text-[var(--accent-text)]">
                    {activeInn.runs}/{activeInn.wickets}
                  </span>
                </h1>
              </div>

              <div className="text-left sm:text-right">
                <p className="font-display text-2xl font-bold text-[var(--text)]">
                  {activeInn.overs}{" "}
                  <span className="text-xs font-normal text-[var(--text-muted)]">ov</span>
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  CRR:{" "}
                  <span className="font-semibold text-[var(--text)]">
                    {activeInn.runRate.toFixed(2)}
                  </span>
                  {scoreboard?.target ? ` · Target ${scoreboard.target}` : ""}
                </p>
              </div>
            </div>

            {scoreboard?.currentInnings === 2 && (
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                1st Innings: {scoreboard.innings1.battingTeam} {scoreboard.innings1.runs}/
                {scoreboard.innings1.wickets} ({scoreboard.innings1.overs})
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-1.5" aria-label="Recent deliveries">
              {recentBalls.length === 0 ? (
                <span className="text-xs text-[var(--text-subtle)]">
                  Waiting for first delivery...
                </span>
              ) : (
                recentBalls.map((b) => <BallChip key={b.seq} ball={b} />)
              )}
            </div>
          </>
        )}
      </Card>

      {summary && (
        <Card
          padding="md"
          aria-label="Innings summary"
          className="border-[var(--accent)]/35 bg-[var(--accent-soft)]"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            Innings {summary.innings} Summary · Cycle {summary.cycle}
          </p>
          <p className="mt-1 text-sm text-[var(--text)]">{summary.summary}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[var(--text-muted)]">
            {summary.highlights.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
});
