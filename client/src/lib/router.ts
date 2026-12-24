import { useCallback, useEffect, useState } from "react";

export type AppRoute = "/" | "/login" | "/signup" | "/match/demo";

function normalizePath(pathname: string): AppRoute {
  if (pathname === "/login") return "/login";
  if (pathname === "/signup") return "/signup";
  if (pathname.startsWith("/match")) return "/match/demo";
  return "/";
}

export function useRoute() {
  const [route, setRoute] = useState<AppRoute>(() => normalizePath(window.location.pathname));

  useEffect(() => {
    const onPop = () => setRoute(normalizePath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((to: string) => {
    const next = normalizePath(to);
    if (window.location.pathname !== to) {
      window.history.pushState({}, "", to);
    }
    setRoute(next);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  return { route, navigate };
}
