import { memo } from "react";
import { TrophyIcon } from "../Icons";
import { Card, EmptyState, Skeleton } from "../ui";
import { LeaderboardEntry } from "../../lib/types";

interface LeaderboardProps {
  entries: LeaderboardEntry[];
  loading: boolean;
}

export const Leaderboard = memo(function Leaderboard({ entries, loading }: LeaderboardProps) {
  return (
    <Card padding="md" aria-label="Live leaderboard">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text)]">
          Leaderboard
        </h2>
        <span className="text-xs text-[var(--text-subtle)]">{entries.length} fans</span>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<TrophyIcon className="h-6 w-6" />}
          title="No scores yet"
          description="Lock a prediction to be the first fan on the board."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border)] text-xs uppercase text-[var(--text-subtle)]">
              <tr>
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">Fan</th>
                <th className="py-2 pr-2 text-right">Exact</th>
                <th className="py-2 pr-2 text-right">Total</th>
                <th className="py-2 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {entries.map((entry, idx) => (
                <tr key={entry.userId}>
                  <td className="py-2.5 pr-2 font-medium text-[var(--text-subtle)]">{idx + 1}</td>
                  <td className="py-2.5 pr-2 font-medium text-[var(--text)]">{entry.name}</td>
                  <td className="py-2.5 pr-2 text-right text-[var(--text-muted)]">
                    {entry.exactHits}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-[var(--text-muted)]">
                    {entry.totalPredictions}
                  </td>
                  <td className="font-display py-2.5 text-right font-bold text-[var(--accent-text)]">
                    {entry.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
});
