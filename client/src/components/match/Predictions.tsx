import { FormEvent, memo, useState } from "react";
import { Button, Card, ErrorState } from "../ui";
import { api, ApiError } from "../../lib/api";
import { Bucket, Scoreboard } from "../../lib/types";

interface PredictionsProps {
  matchId: string;
  oversPerInnings: number;
  scoreboard: Scoreboard | null;
  token: string | null;
  onRequireAuth: () => void;
  onSessionExpired: () => void;
}

const BUCKETS: Bucket[] = ["0-5", "6-10", "11+"];

export const Predictions = memo(function Predictions({
  matchId,
  oversPerInnings,
  scoreboard,
  token,
  onRequireAuth,
  onSessionExpired,
}: PredictionsProps) {
  const currentInnings = scoreboard?.currentInnings ?? 1;
  const currentOver =
    currentInnings === 2
      ? scoreboard?.innings2.currentOver ?? 1
      : scoreboard?.innings1.currentOver ?? 1;

  const [selectedOver, setSelectedOver] = useState<number>(
    Math.min(oversPerInnings, currentOver + 1)
  );
  const [bucket, setBucket] = useState<Bucket>("6-10");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const overs = Array.from({ length: oversPerInnings }, (_, i) => i + 1);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!token) {
      onRequireAuth();
      return;
    }

    setLoading(true);
    try {
      await api.submitPrediction(
        matchId,
        { innings: currentInnings, over: selectedOver, bucket },
        token
      );
      setSuccess(`Locked! Innings ${currentInnings}, Over ${selectedOver} → ${bucket} runs.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        setError("Session expired. Please sign in again.");
      } else {
        setError(err instanceof Error ? err.message : "Could not lock prediction.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card padding="md" aria-label="Over predictions">
      <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text)]">
        Predict Over Runs
      </h2>
      <p className="mt-1 text-xs text-[var(--text-muted)]">
        Exact bucket: <strong className="text-[var(--accent-text)]">10 pts</strong> · Adjacent:{" "}
        <strong className="text-[var(--warn-text)]">3 pts</strong>. Locks when the over starts.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label
            htmlFor="predict-over"
            className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
          >
            Target Over (Innings {currentInnings})
          </label>
          <select
            id="predict-over"
            value={selectedOver}
            onChange={(e) => setSelectedOver(Number(e.target.value))}
            className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
          >
            {overs.map((ov) => (
              <option key={ov} value={ov}>
                Over {ov} {ov <= currentOver ? "(started / locked)" : "(open)"}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
            Runs Bucket
          </span>
          <div className="grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={bucket === b}
                onClick={() => setBucket(b)}
                className={`min-h-[44px] cursor-pointer rounded-xl border px-3 text-sm font-bold transition ${
                  bucket === b
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                }`}
              >
                {b}
              </button>
            ))}
          </div>
        </div>

        {error && <ErrorState message={error} />}
        {success && (
          <p
            role="status"
            className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-text)]"
          >
            {success}
          </p>
        )}

        <Button type="submit" loading={loading} className="w-full">
          {token ? "Lock Prediction" : "Sign in to Predict"}
        </Button>
      </form>
    </Card>
  );
});
