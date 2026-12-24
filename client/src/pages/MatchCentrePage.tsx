import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BoltIcon, ChatIcon, SparkleIcon, TargetIcon, TrophyIcon } from "../components/Icons";
import { AskMatch } from "../components/match/AskMatch";
import { BallFeed } from "../components/match/BallFeed";
import { Chat } from "../components/match/Chat";
import { Leaderboard } from "../components/match/Leaderboard";
import { Predictions } from "../components/match/Predictions";
import { Scoreboard } from "../components/match/Scoreboard";
import { ErrorState, Toast, ToastData } from "../components/ui";
import { useMatchSocket } from "../hooks/useMatchSocket";
import { api } from "../lib/api";
import {
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchSummary,
  Scoreboard as ScoreboardData,
  User,
} from "../lib/types";

type MobileTab = "feed" | "predict" | "leaderboard" | "chat" | "ask";

interface MatchCentrePageProps {
  matchId: string;
  token: string | null;
  user: User | null;
  navigate: (to: string) => void;
  onSessionExpired: () => void;
}

const OFFLINE_CACHE_KEY = "krikbuzz_offline_scoreboard";

export default function MatchCentrePage({
  matchId,
  token,
  user,
  navigate,
  onSessionExpired,
}: MatchCentrePageProps) {
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [scoreboard, setScoreboard] = useState<ScoreboardData | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [summary, setSummary] = useState<InningsSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>("feed");
  const [toast, setToast] = useState<ToastData | null>(null);
  const [alertsEnabled, setAlertsEnabled] = useState(false);

  const matchRef = useRef<MatchSummary | null>(null);
  const alertsRef = useRef(false);
  alertsRef.current = alertsEnabled;

  useEffect(() => {
    const onSelectTab = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (
        detail === "feed" ||
        detail === "predict" ||
        detail === "leaderboard" ||
        detail === "chat" ||
        detail === "ask"
      ) {
        setMobileTab(detail);
      }
    };
    window.addEventListener("kb:select-tab", onSelectTab);
    return () => window.removeEventListener("kb:select-tab", onSelectTab);
  }, []);

  const showToast = useCallback((message: string, tone: ToastData["tone"] = "accent") => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getMatches();
      const target = data.matches.find((m) => m.id === matchId) ?? data.matches[0];
      if (!target) {
        setLoadError("Match not found.");
        return;
      }
      matchRef.current = target;
      setMatch(target);
      setScoreboard(target.scoreboard);
      try {
        localStorage.setItem(
          OFFLINE_CACHE_KEY,
          JSON.stringify({ match: target, scoreboard: target.scoreboard })
        );
      } catch {
        // ignore quota errors
      }

      const [ballsData, lbData, chatData, sumData] = await Promise.all([
        api.getBallsSince(target.id, 0),
        api.getLeaderboard(target.id),
        api.getChat(target.id),
        api.getSummary(target.id),
      ]);

      setBalls([...ballsData.balls].reverse().slice(0, 40));
      setLeaderboard(lbData.leaderboard);
      setChatMessages(chatData.messages);
      if (sumData.summary) setSummary(sumData.summary);
    } catch {
      try {
        const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw) as { match?: MatchSummary; scoreboard?: ScoreboardData };
          if (cached.match) {
            matchRef.current = cached.match;
            setMatch(cached.match);
          }
          if (cached.scoreboard) setScoreboard(cached.scoreboard);
          setLoadError("Offline mode — showing last saved scorecard.");
          return;
        }
      } catch {
        // ignore parse errors
      }
      setLoadError("Could not load match data. Please check your connection.");
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const notifyWicket = useCallback((ball: BallRecord) => {
    if (!alertsRef.current || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    const body = `${ball.batter} is out (${ball.wicketType ?? "wicket"}) off ${ball.bowler}!`;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification("WICKET! — Krikbuzz Live", { body, icon: "/icon.svg" }))
        .catch(() => new Notification("WICKET! — Krikbuzz Live", { body }));
    } else {
      new Notification("WICKET! — Krikbuzz Live", { body });
    }
  }, []);

  const handleToggleAlerts = useCallback(async () => {
    if (!("Notification" in window)) {
      showToast("Notifications are not supported on this browser.", "warn");
      return;
    }
    if (alertsEnabled) {
      setAlertsEnabled(false);
      showToast("Wicket alerts turned off.", "warn");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      setAlertsEnabled(true);
      showToast("Wicket alerts enabled!");
    } else {
      showToast("Notification permission was denied.", "danger");
    }
  }, [alertsEnabled, showToast]);

  const handleBall = useCallback(
    (ball: BallRecord, nextBoard?: ScoreboardData) => {
      setBalls((prev) =>
        prev.some((b) => b.seq === ball.seq) ? prev : [ball, ...prev].slice(0, 40)
      );
      if (ball.isWicket) notifyWicket(ball);
      if (nextBoard) {
        setScoreboard(nextBoard);
        try {
          localStorage.setItem(
            OFFLINE_CACHE_KEY,
            JSON.stringify({ match: matchRef.current, scoreboard: nextBoard })
          );
        } catch {
          // ignore
        }
      }
    },
    [notifyWicket]
  );

  const handleChat = useCallback((message: ChatMessage) => {
    setChatMessages((prev) =>
      prev.some((m) => m.id === message.id) ? prev : [...prev, message].slice(-50)
    );
  }, []);

  const handleCommentary = useCallback((seq: number, commentary: string) => {
    setBalls((prev) => prev.map((b) => (b.seq === seq ? { ...b, commentary } : b)));
  }, []);

  const handleRecovered = useCallback(
    (count: number) => {
      showToast(`${count} ball${count === 1 ? "" : "s"} recovered after reconnect`);
    },
    [showToast]
  );

  const { status, lastSeqRef } = useMatchSocket({
    matchId,
    initialSeq: scoreboard?.latestSeq ?? 0,
    onBall: handleBall,
    onChat: handleChat,
    onLeaderboard: setLeaderboard,
    onCommentary: handleCommentary,
    onSummary: setSummary,
    onRecovered: handleRecovered,
  });

  const recentBalls = useMemo(() => [...balls].slice(0, 12).reverse(), [balls]);
  const oversPerInnings = match?.oversPerInnings ?? 5;
  const requireAuth = useCallback(() => navigate("/login"), [navigate]);

  const navItems: Array<{ id: MobileTab; label: string; icon: typeof BoltIcon }> = [
    { id: "feed", label: "Feed", icon: BoltIcon },
    { id: "predict", label: "Predict", icon: TargetIcon },
    { id: "leaderboard", label: "Ranks", icon: TrophyIcon },
    { id: "chat", label: "Chat", icon: ChatIcon },
    { id: "ask", label: "Ask AI", icon: SparkleIcon },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 pb-24 pt-5 lg:pb-12">
      {loadError && <ErrorState message={loadError} onRetry={() => void loadInitial()} />}

      <Scoreboard
        title={match?.title ?? "IND vs AUS — Demo T5"}
        scoreboard={scoreboard}
        recentBalls={recentBalls}
        status={status}
        loading={loading}
        alertsEnabled={alertsEnabled}
        onToggleAlerts={() => void handleToggleAlerts()}
        summary={summary}
      />

      {/* Desktop two-column layout */}
      <div className="hidden gap-5 lg:grid lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <BallFeed balls={balls} latestSeq={lastSeqRef.current} loading={loading} />
          <AskMatch matchId={matchId} />
        </div>
        <div className="space-y-5 lg:col-span-5">
          <Predictions
            matchId={matchId}
            oversPerInnings={oversPerInnings}
            scoreboard={scoreboard}
            token={token}
            onRequireAuth={requireAuth}
            onSessionExpired={onSessionExpired}
          />
          <Leaderboard entries={leaderboard} loading={loading} />
          <Chat
            matchId={matchId}
            messages={chatMessages}
            loading={loading}
            token={token}
            currentUserId={user?.id}
            onRequireAuth={requireAuth}
            onSessionExpired={onSessionExpired}
          />
        </div>
      </div>

      {/* Mobile single-panel view controlled by bottom tab bar */}
      <div className="lg:hidden">
        {mobileTab === "feed" && (
          <BallFeed balls={balls} latestSeq={lastSeqRef.current} loading={loading} />
        )}
        {mobileTab === "predict" && (
          <Predictions
            matchId={matchId}
            oversPerInnings={oversPerInnings}
            scoreboard={scoreboard}
            token={token}
            onRequireAuth={requireAuth}
            onSessionExpired={onSessionExpired}
          />
        )}
        {mobileTab === "leaderboard" && <Leaderboard entries={leaderboard} loading={loading} />}
        {mobileTab === "chat" && (
          <Chat
            matchId={matchId}
            messages={chatMessages}
            loading={loading}
            token={token}
            currentUserId={user?.id}
            onRequireAuth={requireAuth}
            onSessionExpired={onSessionExpired}
          />
        )}
        {mobileTab === "ask" && <AskMatch matchId={matchId} />}
      </div>

      {/* Mobile bottom tab bar (44px+ tap targets) */}
      <nav
        aria-label="Match centre tabs"
        className="kb-card-glass fixed bottom-0 left-0 right-0 z-30 border-x-0 border-b-0 px-2 py-1.5 lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileTab(item.id)}
                className={`flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold transition ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
