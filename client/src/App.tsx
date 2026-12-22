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

interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  totalPredictions: number;
}

interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

interface InningsSummary {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  summary: string;
  highlights: [string, string, string];
  createdAt: string;
}

type Tab = "feed" | "predict" | "leaderboard" | "chat" | "ask";
type Bucket = "0-5" | "6-10" | "11+";

function ballBadge(ball: BallRecord): { label: string; className: string } {
  if (ball.isWicket) return { label: "W", className: "bg-rose-500 text-white" };
  if (ball.extraType === "wide") return { label: "wd", className: "bg-amber-500/80 text-slate-950" };
  if (ball.extraType === "noball") return { label: "nb", className: "bg-amber-500/80 text-slate-950" };
  if (ball.runsBatter === 6) return { label: "6", className: "bg-purple-500 text-white" };
  if (ball.runsBatter === 4) return { label: "4", className: "bg-emerald-500 text-slate-950" };
  return { label: String(ball.totalRuns), className: "bg-slate-700 text-slate-100" };
}

function loadSavedSession(): { token: string | null; user: User | null } {
  try {
    const token = localStorage.getItem("krikbuzz_token");
    const rawUser = localStorage.getItem("krikbuzz_user");
    return {
      token,
      user: rawUser ? (JSON.parse(rawUser) as User) : null,
    };
  } catch {
    return { token: null, user: null };
  }
}

export default function App() {
  const initialSession = useRef(loadSavedSession());

  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [tab, setTab] = useState<Tab>("feed");
  const [wsStatus, setWsStatus] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const [loadError, setLoadError] = useState<string | null>(null);

  const [showAuth, setShowAuth] = useState(false);
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(initialSession.current.token);
  const [user, setUser] = useState<User | null>(initialSession.current.user);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [predOver, setPredOver] = useState<number>(2);
  const [predBucket, setPredBucket] = useState<Bucket>("6-10");
  const [predStatus, setPredStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [predLoading, setPredLoading] = useState(false);

  const [chatInput, setChatInput] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);

  const [summary, setSummary] = useState<InningsSummary | null>(null);
  const [askQuestion, setAskQuestion] = useState("");
  const [askAnswer, setAskAnswer] = useState<{ answer: string; refused: boolean } | null>(null);
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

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

        const activeOv =
          demo.scoreboard.currentInnings === 2
            ? demo.scoreboard.innings2.currentOver
            : demo.scoreboard.innings1.currentOver;
        setPredOver(Math.min(demo.oversPerInnings, activeOv + 1));

        const [ballsRes, lbRes, chatRes, sumRes] = await Promise.all([
          fetch(`/api/matches/${demo.id}/balls?since=0`),
          fetch(`/api/matches/${demo.id}/leaderboard`),
          fetch(`/api/matches/${demo.id}/chat`),
          fetch(`/api/matches/${demo.id}/summary`),
        ]);

        if (ballsRes.ok) {
          const ballsData = await ballsRes.json();
          const list: BallRecord[] = ballsData.balls ?? [];
          for (const b of list) {
            seenSeqsRef.current.add(b.seq);
            if (b.seq > lastSeqRef.current) lastSeqRef.current = b.seq;
          }
          if (active) setBalls([...list].reverse().slice(0, 40));
        }
        if (lbRes.ok && active) {
          const lbData = await lbRes.json();
          setLeaderboard(lbData.leaderboard ?? []);
        }
        if (chatRes.ok && active) {
          const chatData = await chatRes.json();
          setChatMessages(chatData.messages ?? []);
        }
        if (sumRes.ok && active) {
          const sumData = await sumRes.json();
          if (sumData.summary) setSummary(sumData.summary);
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
          } else if (msg.type === "chat" && msg.message) {
            setChatMessages((prev) =>
              prev.some((m) => m.id === msg.message.id)
                ? prev
                : [...prev, msg.message].slice(-50)
            );
          } else if (msg.type === "leaderboard" && Array.isArray(msg.leaderboard)) {
            setLeaderboard(msg.leaderboard);
          } else if (msg.type === "commentary" && typeof msg.seq === "number") {
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b
              )
            );
          } else if (msg.type === "summary" && msg.summary) {
            setSummary(msg.summary);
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error ?? `Authentication failed (${res.status})`);
        return;
      }
      localStorage.setItem("krikbuzz_token", data.token);
      localStorage.setItem("krikbuzz_user", JSON.stringify(data.user));
      setToken(data.token);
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
    localStorage.removeItem("krikbuzz_user");
    setToken(null);
    setUser(null);
  }

  async function handlePredict(e: FormEvent) {
    e.preventDefault();
    if (!token) {
      setShowAuth(true);
      setPredStatus({ kind: "err", text: "Please sign in first to submit a prediction." });
      return;
    }
    if (!match || !scoreboard) return;

    setPredLoading(true);
    setPredStatus(null);
    try {
      const res = await fetch(`/api/matches/${match.id}/predictions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          innings: scoreboard.currentInnings,
          over: predOver,
          bucket: predBucket,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        handleLogout();
        setShowAuth(true);
        setPredStatus({ kind: "err", text: "Session expired. Please sign in again." });
        return;
      }
      if (!res.ok) {
        setPredStatus({ kind: "err", text: data.error ?? `Request failed (${res.status})` });
        return;
      }
      setPredStatus({
        kind: "ok",
        text: `Locked! Innings ${scoreboard.currentInnings}, Over ${predOver} → ${predBucket} runs.`,
      });
    } catch {
      setPredStatus({ kind: "err", text: "Network error. Try again." });
    } finally {
      setPredLoading(false);
    }
  }

  async function handleChatSend(e: FormEvent) {
    e.preventDefault();
    if (!token) {
      setShowAuth(true);
      setChatError("Please sign in to join fan chat.");
      return;
    }
    if (!match || !chatInput.trim()) return;

    setChatSending(true);
    setChatError(null);
    try {
      const res = await fetch(`/api/matches/${match.id}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: chatInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        handleLogout();
        setShowAuth(true);
        setChatError("Session expired. Please sign in again.");
        return;
      }
      if (!res.ok) {
        setChatError(data.error ?? `Request failed (${res.status})`);
        return;
      }
      setChatInput("");
    } catch {
      setChatError("Network error. Try again.");
    } finally {
      setChatSending(false);
    }
  }

  async function submitAsk(q: string) {
    if (!match || !q.trim()) return;
    setAskLoading(true);
    setAskError(null);
    setAskQuestion(q);
    try {
      const res = await fetch(`/api/matches/${match.id}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAskError(data.error ?? `Request failed (${res.status})`);
        return;
      }
      setAskAnswer({ answer: data.answer, refused: Boolean(data.refused) });
    } catch {
      setAskError("Network error. Try again.");
    } finally {
      setAskLoading(false);
    }
  }

  function handleAskSubmit(e: FormEvent) {
    e.preventDefault();
    void submitAsk(askQuestion);
  }

  const activeInnings =
    scoreboard?.currentInnings === 2 ? scoreboard.innings2 : scoreboard?.innings1;
  const recentBalls = [...balls].slice(0, 12).reverse();
  const upcomingOvers = match
    ? Array.from({ length: match.oversPerInnings }, (_, i) => i + 1)
    : [1, 2, 3, 4, 5];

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

        {/* Innings Summary Banner */}
        {summary && (
          <section
            aria-label="Innings summary"
            className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Innings {summary.innings} Summary · Cycle {summary.cycle}
              </h3>
            </div>
            <p className="mt-1 text-sm text-slate-200">{summary.summary}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-300">
              {summary.highlights.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          </section>
        )}

        {/* Navigation Tabs */}
        <nav
          role="tablist"
          aria-label="Match sections"
          className="grid grid-cols-5 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1"
        >
          {(
            [
              ["feed", "Feed"],
              ["predict", "Predict"],
              ["leaderboard", "Ranks"],
              ["chat", "Chat"],
              ["ask", "Ask AI"],
            ] as Array<[Tab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded-lg py-2 text-xs font-semibold transition sm:text-sm ${
                tab === id
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Live Feed Tab */}
        {tab === "feed" && (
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
        )}

        {/* Predictions Tab */}
        {tab === "predict" && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              Predict Over Runs
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Exact bucket: <span className="text-emerald-400 font-semibold">10 pts</span> · Adjacent bucket:{" "}
              <span className="text-amber-300 font-semibold">3 pts</span>. Locks once the over starts.
            </p>

            <form onSubmit={handlePredict} className="mt-4 space-y-4">
              <div>
                <label htmlFor="pred-over" className="mb-1 block text-xs text-slate-400">
                  Target Over (Innings {scoreboard?.currentInnings ?? 1})
                </label>
                <select
                  id="pred-over"
                  value={predOver}
                  onChange={(e) => setPredOver(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {upcomingOvers.map((ov) => (
                    <option key={ov} value={ov}>
                      Over {ov}
                      {activeInnings && ov <= activeInnings.currentOver ? " (current / locked)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="mb-2 block text-xs text-slate-400">Runs Bucket</span>
                <div className="grid grid-cols-3 gap-2">
                  {(["0-5", "6-10", "11+"] as Bucket[]).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setPredBucket(b)}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-semibold ${
                        predBucket === b
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              {predStatus && (
                <p
                  role="alert"
                  className={`rounded-lg px-3 py-2 text-xs ${
                    predStatus.kind === "ok"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {predStatus.text}
                </p>
              )}

              <button
                type="submit"
                disabled={predLoading}
                className="w-full rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {predLoading ? "Submitting..." : "Lock Prediction"}
              </button>
            </form>
          </section>
        )}

        {/* Leaderboard Tab */}
        {tab === "leaderboard" && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-300">
              Live Leaderboard
            </h3>
            {leaderboard.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">
                No predictions scored yet. Lock a prediction in the Predict tab!
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Fan</th>
                      <th className="py-2 pr-3 text-right">Exact</th>
                      <th className="py-2 pr-3 text-right">Total</th>
                      <th className="py-2 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {leaderboard.map((entry, idx) => (
                      <tr key={entry.userId}>
                        <td className="py-2.5 pr-3 text-slate-400">{idx + 1}</td>
                        <td className="py-2.5 pr-3 font-medium text-slate-100">{entry.name}</td>
                        <td className="py-2.5 pr-3 text-right text-slate-400">{entry.exactHits}</td>
                        <td className="py-2.5 pr-3 text-right text-slate-400">{entry.totalPredictions}</td>
                        <td className="py-2.5 text-right font-bold text-emerald-400">{entry.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Fan Chat Tab */}
        {tab === "chat" && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                Fan Chat
              </h3>
              <span className="text-xs text-slate-500">5 msgs / 10s · Moderated</span>
            </div>

            <div className="mb-3 max-h-80 space-y-2 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-3">
              {chatMessages.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  Be the first fan to cheer!
                </p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="rounded-lg bg-slate-900 px-3 py-2">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="font-semibold text-emerald-300">{m.userName}</span>
                      <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-200">{m.text}</p>
                  </div>
                ))
              )}
            </div>

            {chatError && (
              <p role="alert" className="mb-2 rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
                {chatError}
              </p>
            )}

            <form onSubmit={handleChatSend} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={300}
                placeholder={user ? "Say something about the match..." : "Sign in to chat..."}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                aria-label="Chat message"
              />
              <button
                type="submit"
                disabled={chatSending || !chatInput.trim()}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                Send
              </button>
            </form>
          </section>
        )}

        {/* Ask the Match Tab */}
        {tab === "ask" && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              Ask the Match
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Answers are grounded strictly in live database stats. Out-of-scope questions are refused.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                "Who is the top scorer?",
                "What is the run rate?",
                "Who is the top bowler?",
                "How many boundaries?",
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void submitAsk(q)}
                  className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300 hover:border-emerald-500 hover:text-emerald-300"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleAskSubmit} className="mt-4 flex gap-2">
              <input
                type="text"
                value={askQuestion}
                onChange={(e) => setAskQuestion(e.target.value)}
                placeholder="Ask about score, wickets, extras, top scorer..."
                aria-label="Ask the match question"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={askLoading || !askQuestion.trim()}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {askLoading ? "..." : "Ask"}
              </button>
            </form>

            {askError && (
              <p role="alert" className="mt-3 rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
                {askError}
              </p>
            )}

            {askAnswer && (
              <div
                aria-live="polite"
                className={`mt-4 rounded-xl border p-4 text-sm ${
                  askAnswer.refused
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                }`}
              >
                {askAnswer.answer}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
