import { useCallback, useEffect, useState } from "react";
import { BoltIcon, ChatIcon, SparkleIcon, TargetIcon } from "../components/Icons";
import { Badge, Button, Card, Skeleton } from "../components/ui";
import { useMatchSocket } from "../hooks/useMatchSocket";
import { api } from "../lib/api";
import { BallRecord, MatchSummary, Scoreboard } from "../lib/types";

interface LandingPageProps {
  navigate: (to: string) => void;
}

const FEATURES = [
  {
    icon: BoltIcon,
    title: "Ball-by-ball Feed",
    desc: "Sub-second WebSocket updates with replay recovery so a dropped signal never loses a delivery.",
  },
  {
    icon: TargetIcon,
    title: "Over Predictions",
    desc: "Predict the next over's runs bucket before it starts. Exact hits earn 10 pts, adjacent earn 3.",
  },
  {
    icon: ChatIcon,
    title: "Moderated Fan Chat",
    desc: "Real-time match banter with rate limiting and dual-layer English + Hinglish abuse filtering.",
  },
  {
    icon: SparkleIcon,
    title: "Ask the Match",
    desc: "Ask questions by text or voice. Every number comes directly from stored ball data — zero guesses.",
  },
];

export default function LandingPage({ navigate }: LandingPageProps) {
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [lastBall, setLastBall] = useState<BallRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .getMatches()
      .then((data) => {
        if (!active) return;
        const demo = data.matches[0];
        if (demo) {
          setMatch(demo);
          setScoreboard(demo.scoreboard);
        }
      })
      .catch(() => {
        // landing degrades gracefully
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleBall = useCallback((ball: BallRecord, nextBoard?: Scoreboard) => {
    setLastBall(ball);
    if (nextBoard) setScoreboard(nextBoard);
  }, []);

  const { status } = useMatchSocket({
    matchId: "demo",
    initialSeq: scoreboard?.latestSeq ?? 0,
    onBall: handleBall,
  });

  const activeInn =
    scoreboard?.currentInnings === 2 ? scoreboard.innings2 : scoreboard?.innings1;
  const ballsToday = lastBall?.seq ?? scoreboard?.latestSeq ?? 0;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:pt-16">
      {/* Hero */}
      <section className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="kb-fade-up lg:col-span-7">
          <Badge tone={status === "live" ? "accent" : "warn"} pulse={status === "live"}>
            {status === "live" ? "ALWAYS-LIVE DEMO MATCH" : "CONNECTING TO FEED"}
          </Badge>

          <h1 className="font-display mt-5 text-4xl font-bold leading-[1.08] tracking-tight text-[var(--text)] sm:text-5xl lg:text-6xl">
            Every ball, every fan,{" "}
            <span className="text-[var(--accent-text)]">zero delay.</span>
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--text-muted)] sm:text-lg">
            A real-time cricket match centre built for mobile networks. Follow live scores,
            lock over predictions, chat with fans, and ask grounded AI questions about the match.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={() => navigate("/match/demo")}>
              Watch live
            </Button>
            <Button size="lg" variant="secondary" onClick={() => navigate("/signup")}>
              Sign up free
            </Button>
          </div>
        </div>

        {/* Live score preview card */}
        <div className="kb-fade-up lg:col-span-5" style={{ animationDelay: "80ms" }}>
          <Card glass padding="lg" className="relative overflow-hidden">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {match?.title ?? "IND vs AUS — Demo T5"}
              </span>
              <Badge tone="accent" pulse>
                LIVE
              </Badge>
            </div>

            {loading || !activeInn ? (
              <div className="mt-5 space-y-3">
                <Skeleton className="h-10 w-44" />
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : (
              <div className="mt-5">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <p className="text-xs text-[var(--text-muted)]">
                      Innings {scoreboard?.currentInnings} · Cycle {scoreboard?.cycle}
                    </p>
                    <p className="font-display mt-1 text-4xl font-bold tracking-tight text-[var(--text)]">
                      {activeInn.battingTeam}{" "}
                      <span className="text-[var(--accent-text)]">
                        {activeInn.runs}/{activeInn.wickets}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-xl font-bold text-[var(--text)]">
                      {activeInn.overs}{" "}
                      <span className="text-xs font-normal text-[var(--text-muted)]">ov</span>
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      CRR {activeInn.runRate.toFixed(2)}
                    </p>
                  </div>
                </div>

                <div
                  aria-live="polite"
                  className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                    Latest Delivery {lastBall ? `· seq #${lastBall.seq}` : ""}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text)]">
                    {lastBall?.commentary ?? "Streaming live ball-by-ball updates..."}
                  </p>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4 w-full"
                  onClick={() => navigate("/match/demo")}
                >
                  Open full match centre →
                </Button>
              </div>
            )}
          </Card>
        </div>
      </section>

      {/* Live Stats Strip */}
      <section aria-label="Live platform stats" className="mt-12 grid gap-4 sm:grid-cols-3">
        <Card padding="md" className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-[var(--text-muted)]">Balls Today</p>
            <p className="font-display mt-1 text-2xl font-bold text-[var(--text)]">
              {ballsToday > 0 ? ballsToday.toLocaleString() : "—"}
            </p>
          </div>
          <Badge tone="accent">Live seq</Badge>
        </Card>
        <Card padding="md" className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-[var(--text-muted)]">Connected Fans</p>
            <p className="font-display mt-1 text-2xl font-bold text-[var(--text)]">50+</p>
          </div>
          <Badge tone="info">Verified</Badge>
        </Card>
        <Card padding="md" className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-[var(--text-muted)]">Update Target</p>
            <p className="font-display mt-1 text-2xl font-bold text-[var(--text)]">&lt; 1s</p>
          </div>
          <Badge tone="neutral">WebSocket</Badge>
        </Card>
      </section>

      {/* Feature Grid */}
      <section aria-label="Core features" className="mt-14">
        <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
          Built for match-day speed
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-[var(--text-muted)] sm:text-base">
          Everything a cricket fan keeps open during a tight chase, designed to stay fast and
          grounded even on shaky mobile connections.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, idx) => {
            const Icon = f.icon;
            return (
              <Card
                key={f.title}
                className="kb-hover-lift kb-fade-up flex flex-col"
                style={{ animationDelay: `${idx * 60}ms` }}
              >
                <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <Icon />
                </div>
                <h3 className="font-display text-base font-bold text-[var(--text)]">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">{f.desc}</p>
              </Card>
            );
          })}
        </div>
      </section>

      <footer className="mt-16 border-t border-[var(--border)] pt-6 text-center text-xs text-[var(--text-muted)]">
        Krikbuzz Live · Real-time cricket match centre with grounded AI &amp; WebSocket replay.
      </footer>
    </div>
  );
}
