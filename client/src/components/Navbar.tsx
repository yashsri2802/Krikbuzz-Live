import { LogoMark, MoonIcon, SunIcon } from "./Icons";
import { Button, Toggle } from "./ui";
import { Theme } from "../hooks/useTheme";
import { User } from "../lib/types";
import { AppRoute } from "../lib/router";

interface NavbarProps {
  route: AppRoute;
  navigate: (to: string) => void;
  theme: Theme;
  onToggleTheme: () => void;
  user: User | null;
  onLogout: () => void;
}

export function Navbar({
  route,
  navigate,
  theme,
  onToggleTheme,
  user,
  onLogout,
}: NavbarProps) {
  const linkClass = (active: boolean) =>
    `inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium transition ${
      active
        ? "text-[var(--accent-text)] bg-[var(--accent-soft)]"
        : "text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-muted)]"
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface-glass)] backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigate("/");
          }}
          className="flex min-h-[44px] items-center gap-2.5 text-[var(--text)] no-underline"
        >
          <LogoMark className="h-8 w-8 shrink-0" />
          <div className="leading-tight">
            <span className="font-display block text-base font-bold tracking-tight">
              Krikbuzz <span className="text-[var(--accent-text)]">Live</span>
            </span>
            <span className="hidden text-[11px] text-[var(--text-muted)] sm:block">
              Match Centre
            </span>
          </div>
        </a>

        <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
          <a
            href="/match/demo"
            onClick={(e) => {
              e.preventDefault();
              navigate("/match/demo");
            }}
            className={linkClass(route === "/match/demo")}
          >
            Live Match
          </a>
          <a
            href="/match/demo#ranks"
            onClick={(e) => {
              e.preventDefault();
              navigate("/match/demo");
              window.setTimeout(() => {
                window.dispatchEvent(new CustomEvent("kb:select-tab", { detail: "leaderboard" }));
              }, 80);
            }}
            className={linkClass(false)}
          >
            Leaderboard
          </a>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <Toggle
            pressed={theme === "light"}
            onToggle={onToggleTheme}
            label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
          </Toggle>

          {user ? (
            <>
              <span className="hidden text-xs font-medium text-[var(--text-muted)] sm:inline">
                {user.name}
              </span>
              <Button variant="secondary" size="sm" onClick={onLogout}>
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate("/login")}
                className="hidden sm:inline-flex"
              >
                Log in
              </Button>
              <Button size="sm" onClick={() => navigate("/signup")}>
                Sign up
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
