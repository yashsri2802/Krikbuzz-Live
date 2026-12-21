import { FormEvent, useEffect, useRef, useState } from "react";

interface User {
  id: string;
  email: string;
  name: string;
  role: "fan" | "admin";
}

interface BallRecord {
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  overNum: number;
  ballInOver: number;
  isLegal: boolean;
  runsBatter: number;
  extras: number;
  totalRuns: number;
  extraType: "wide" | "noball" | "bye" | "legbye" | null;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary: string | null;
}

interface InningsScoreboard {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  currentOver: number;
}

interface Scoreboard {
  matchId: string;
  cycle: number;
  currentInnings: 1 | 2;
  latestSeq: number;
  innings1: InningsScoreboard;
  innings2: InningsScoreboard;
  target: number | null;
}

interface MatchSummary {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  oversPerInnings: number;
  currentCycle: number;
  currentInnings: 1 | 2;
  scoreboard: Scoreboard;
}

function ballBadge(ball: BallRecord): { label: string; className: string } {
  if (ball.isWicket) return { label: "W", className: "bg-rose-500 text-white" };
  if (ball.extraType === "wide") return { label: "wd", className: "bg-amber-500/80 text-slate-950" };
  if (ball.extraType === "noball") return { label: "nb", className: "bg-amber-500/80 text-slate-950" };
  if (ball.runsBatter === 6) return { label: "6", className: "bg-purple-500 text-white" };
  if (ball.runsBatter === 4) return { label: "4", className: "bg-emerald-500 text-slate-950" };
  return { label: String(ball.totalRuns), className: "bg-slate-700 text-slate-100" };
}

export default function App() {
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [wsStatus, setWsStatus] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const [loadError, setLoadError] = useState<string | null>(null);

  const [showAuth, setShowAuth] = useState(false);
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());

  function addBall(ball: BallRecord) {
    if (seenSeqsRef.current.has(ball.seq)) return;
    seenSeqsRef.current.add(ball.seq);
    if (ball.seq > lastSeqRef.current) lastSeqRef.current = ball.seq;
    setBalls((prev) => [ball, ...prev].slice(0, 40));
  }

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;

    async function bootstrap() {
      try {
        const res = await fetch("/api/matches");
        if (!res.ok) throw new Error("Failed to load matches");
        const data = await res.json();
        const demo: MatchSummary | undefined = data.matches?.[0];
        if (!active || !demo) return;
        setMatch(demo);
        setScoreboard(demo.scoreboard);

        const ballsRes = await fetch(`/api/matches/${demo.id}/balls?since=0`);
        if (ballsRes.ok) {
          const ballsData = await ballsRes.json();
          const list: BallRecord[] = ballsData.balls ?? [];
          for (const b of list) {
            seenSeqsRef.current.add(b.seq);
            if (b.seq > lastSeqRef.current) lastSeqRef.current = b.seq;
          }
          if (active) setBalls([...list].reverse().slice(0, 40));
        }

        connectWs(demo.id);
      } catch {
        if (active) setLoadError("Could not connect to match feed. Retrying...");
      }
    }

    function connectWs(matchId: string) {
      if (!active) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (active) {
          setWsStatus("live");
          setLoadError(null);
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "ball" && msg.ball) {
            addBall(msg.ball);
            if (msg.scoreboard) {
              setScoreboard(msg.scoreboard);
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setWsStatus("reconnecting");
        retryTimer = window.setTimeout(() => connectWs(matchId), 1500);
      };
    }

    bootstrap();

    return () => {
      active = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, []);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const endpoint = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const body = mode === "signup" ? { name, email, password } : { email, password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Authentication failed");
        return;
      }
      localStorage.setItem("krikbuzz_token", data.token);
      setUser(data.user);
      setShowAuth(false);
    } catch {
      setAuthError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem("krikbuzz_token");
    setUser(null);
  }

  const activeInnings =
    scoreboard?.currentInnings === 2 ? scoreboard.innings2 : scoreboard?.innings1;
  const recentBalls = [...balls].slice(0, 12).reverse();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-900/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-emerald-400">
              Krikbuzz Live
            </h1>
            <p className="text-xs text-slate-400">{match?.title ?? "Loading match..."}</p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                wsStatus === "live"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-amber-500/20 text-amber-300"
              }`}
              aria-live="polite"
            >
              {wsStatus === "live" ? "LIVE" : wsStatus === "connecting" ? "Connecting..." : "Reconnecting..."}
            </span>
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-200 hover:bg-slate-800"
              >
                {user.name} · Out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuth((v) => !v)}
                className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 py-5">
        {loadError && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
            {loadError}
          </div>
        )}

        {showAuth && !user && (
          <section className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="mb-4 flex gap-2 rounded-lg bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setAuthError(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-sm font-medium ${
                  mode === "signup"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Sign up
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setAuthError(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-sm font-medium ${
                  mode === "login"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Log in
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {mode === "signup" && (
                <div>
                  <label htmlFor="name" className="mb-1 block text-xs text-slate-400">Name</label>
                  <input
                    id="name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                    placeholder="Rohit Fan"
                  />
                </div>
              )}
              <div>
                <label htmlFor="email" className="mb-1 block text-xs text-slate-400">Email</label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  placeholder="fan@example.com"
                />
              </div>
              <div>
                <label htmlFor="password" className="mb-1 block text-xs text-slate-400">Password</label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  placeholder="At least 6 characters"
                />
              </div>
              {authError && (
                <p role="alert" className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
                  {authError}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {submitting ? "Please wait..." : mode === "signup" ? "Create account" : "Sign in"}
              </button>
            </form>
          </section>
        )}

        {/* Scoreboard Card */}
        <section
          aria-label="Live scoreboard"
          className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-900/60 p-5"
        >
          {activeInnings ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="text-xs uppercase tracking-wider text-slate-400">
                    Cycle {scoreboard?.cycle} · Innings {scoreboard?.currentInnings}
                  </p>
                  <h2 className="mt-1 text-2xl font-bold text-white">
                    {activeInnings.battingTeam}{" "}
                    <span className="text-emerald-400">
                      {activeInnings.runs}/{activeInnings.wickets}
                    </span>
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold text-slate-200">
                    {activeInnings.overs} <span className="text-xs text-slate-400">ov</span>
                  </p>
                  <p className="text-xs text-slate-400">
                    CRR: <span className="text-slate-200">{activeInnings.runRate.toFixed(2)}</span>
                    {scoreboard?.target ? ` · Target ${scoreboard.target}` : ""}
                  </p>
                </div>
              </div>

              {scoreboard?.currentInnings === 2 && (
                <p className="mt-2 text-xs text-slate-400">
                  1st Innings: {scoreboard.innings1.battingTeam} {scoreboard.innings1.runs}/
                  {scoreboard.innings1.wickets} ({scoreboard.innings1.overs})
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-1.5" aria-label="Recent balls">
                {recentBalls.length === 0 ? (
                  <span className="text-xs text-slate-500">Waiting for first delivery...</span>
                ) : (
                  recentBalls.map((b) => {
                    const badge = ballBadge(b);
                    return (
                      <span
                        key={b.seq}
                        title={`Seq ${b.seq}: ${b.commentary ?? ""}`}
                        className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-bold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div className="py-6 text-center text-sm text-slate-400">Loading scoreboard...</div>
          )}
        </section>

        {/* Ball-by-ball feed */}
        <section
          aria-label="Ball by ball commentary"
          className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              Ball-by-ball Feed
            </h3>
            <span className="text-xs text-slate-500">seq #{lastSeqRef.current}</span>
          </div>

          {balls.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              No balls bowled yet. First delivery arrives shortly!
            </p>
          ) : (
            <ul className="divide-y divide-slate-800" aria-live="polite">
              {balls.map((b) => {
                const badge = ballBadge(b);
                return (
                  <li key={b.seq} className="flex items-start gap-3 py-3">
                    <span
                      className={`mt-0.5 inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-2 text-xs font-bold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                        <span className="font-medium text-slate-200">
                          {b.overNum - 1}.{b.ballInOver} · {b.bowler} to {b.batter}
                        </span>
                        <span>seq {b.seq}</span>
                      </div>
                      <p className="mt-0.5 text-sm text-slate-300">
                        {b.commentary ?? `${b.totalRuns} run(s)`}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
