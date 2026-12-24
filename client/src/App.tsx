import { lazy, Suspense, useCallback, useState } from "react";
import { Navbar } from "./components/Navbar";
import { Card, Skeleton } from "./components/ui";
import { useTheme } from "./hooks/useTheme";
import { useRoute } from "./lib/router";
import { User } from "./lib/types";

const LandingPage = lazy(() => import("./pages/LandingPage"));
const AuthPage = lazy(() => import("./pages/AuthPage"));
const MatchCentrePage = lazy(() => import("./pages/MatchCentrePage"));

function loadSavedSession(): { token: string | null; user: User | null } {
  try {
    const token = localStorage.getItem("krikbuzz_token");
    const rawUser = localStorage.getItem("krikbuzz_user");
    return { token, user: rawUser ? (JSON.parse(rawUser) as User) : null };
  } catch {
    return { token: null, user: null };
  }
}

function PageFallback() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-10">
      <Card padding="lg" className="space-y-3">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="h-28 w-full" />
      </Card>
    </div>
  );
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const { route, navigate } = useRoute();

  const [session, setSession] = useState(loadSavedSession);

  const handleAuthSuccess = useCallback((token: string, user: User) => {
    try {
      localStorage.setItem("krikbuzz_token", token);
      localStorage.setItem("krikbuzz_user", JSON.stringify(user));
    } catch {
      // ignore storage quota errors
    }
    setSession({ token, user });
  }, []);

  const handleLogout = useCallback(() => {
    try {
      localStorage.removeItem("krikbuzz_token");
      localStorage.removeItem("krikbuzz_user");
    } catch {
      // ignore
    }
    setSession({ token: null, user: null });
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Navbar
        route={route}
        navigate={navigate}
        theme={theme}
        onToggleTheme={toggleTheme}
        user={session.user}
        onLogout={handleLogout}
      />

      <main>
        <Suspense fallback={<PageFallback />}>
          {route === "/" && <LandingPage navigate={navigate} />}
          {route === "/login" && (
            <AuthPage
              key="login"
              initialMode="login"
              navigate={navigate}
              onAuthSuccess={handleAuthSuccess}
            />
          )}
          {route === "/signup" && (
            <AuthPage
              key="signup"
              initialMode="signup"
              navigate={navigate}
              onAuthSuccess={handleAuthSuccess}
            />
          )}
          {route === "/match/demo" && (
            <MatchCentrePage
              matchId="demo"
              token={session.token}
              user={session.user}
              navigate={navigate}
              onSessionExpired={handleLogout}
            />
          )}
        </Suspense>
      </main>
    </div>
  );
}
