import { memo } from "react";
import { Card, EmptyState, Skeleton } from "../ui";
import { BallRecord } from "../../lib/types";
import { BallChip } from "./BallChip";

interface BallFeedProps {
  balls: BallRecord[];
  latestSeq: number;
  loading: boolean;
}

export const BallFeed = memo(function BallFeed({ balls, latestSeq, loading }: BallFeedProps) {
  return (
    <Card padding="md" aria-label="Ball by ball commentary">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text)]">
          Ball-by-ball Feed
        </h2>
        <span className="text-xs text-[var(--text-subtle)]">seq #{latestSeq}</span>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : balls.length === 0 ? (
        <EmptyState
          title="No balls bowled yet"
          description="The first delivery will appear here automatically."
        />
      ) : (
        <ul className="divide-y divide-[var(--border)]" aria-live="polite">
          {balls.map((b) => (
            <li key={b.seq} className="flex items-start gap-3 py-3">
              <div className="mt-0.5">
                <BallChip ball={b} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--text)]">
                    {b.overNum - 1}.{b.ballInOver} · {b.bowler} to {b.batter}
                  </span>
                  <span className="text-[var(--text-subtle)]">seq {b.seq}</span>
                </div>
                <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                  {b.commentary ?? `${b.totalRuns} run(s)`}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
});
