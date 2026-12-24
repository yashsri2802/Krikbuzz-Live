import { FormEvent, useState } from "react";
import { EyeIcon, LogoMark } from "../components/Icons";
import { Badge, Button, Card, ErrorState, Input, Tabs } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { User } from "../lib/types";

interface AuthPageProps {
  initialMode: "login" | "signup";
  navigate: (to: string) => void;
  onAuthSuccess: (token: string, user: User) => void;
}

export default function AuthPage({ initialMode, navigate, onAuthSuccess }: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string; password?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function switchMode(next: "login" | "signup") {
    setMode(next);
    setFieldErrors({});
    setServerError(null);
    navigate(next === "login" ? "/login" : "/signup");
  }

  function validate(): boolean {
    const errs: { name?: string; email?: string; password?: string } = {};
    if (mode === "signup" && name.trim().length < 2) {
      errs.name = "Please enter your name (at least 2 characters).";
    }
    if (!email.trim() || !email.includes("@")) {
      errs.email = "Please enter a valid email address.";
    }
    if (password.length < 6) {
      errs.password = "Password must be at least 6 characters.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setServerError(null);
    if (!validate()) return;

    setLoading(true);
    try {
      const data =
        mode === "signup"
          ? await api.signup({ name: name.trim(), email: email.trim(), password })
          : await api.login({ email: email.trim(), password });
      onAuthSuccess(data.token, data.user);
      navigate("/match/demo");
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : "Unable to reach server. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl items-stretch gap-6 px-4 py-10 lg:grid-cols-2 lg:py-16">
      {/* Left: Cricket-themed visual panel */}
      <Card
        glass
        padding="lg"
        className="hidden flex-col justify-between overflow-hidden lg:flex"
      >
        <div>
          <Badge tone="accent" pulse>
            KRIKBUZZ LIVE
          </Badge>
          <h1 className="font-display mt-5 text-3xl font-bold leading-tight text-[var(--text)]">
            Join the crowd in the <span className="text-[var(--accent-text)]">live stands.</span>
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
            Create a fan account to lock over predictions, climb the live leaderboard, and
            chat in real time with other supporters.
          </p>
        </div>

        {/* Crisp cricket pitch SVG graphic */}
        <div className="my-8 flex items-center justify-center">
          <svg
            viewBox="0 0 280 180"
            className="w-full max-w-xs"
            role="img"
            aria-label="Cricket pitch illustration"
          >
            <ellipse cx="140" cy="90" rx="130" ry="78" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="2" strokeOpacity="0.45" />
            <ellipse cx="140" cy="90" rx="92" ry="52" fill="none" stroke="var(--accent)" strokeWidth="1.2" strokeDasharray="4 4" strokeOpacity="0.55" />
            <rect x="92" y="72" width="96" height="36" rx="4" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.5" />
            <line x1="104" y1="72" x2="104" y2="108" stroke="var(--text-muted)" strokeWidth="1.5" />
            <line x1="176" y1="72" x2="176" y2="108" stroke="var(--text-muted)" strokeWidth="1.5" />
            <circle cx="152" cy="86" r="6" fill="var(--danger)" />
            <path d="M152 86 Q195 45 238 62" stroke="var(--accent)" strokeWidth="2" strokeDasharray="4 3" fill="none" />
            <circle cx="238" cy="62" r="4" fill="var(--accent)" />
          </svg>
        </div>

        <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
          <LogoMark className="h-6 w-6" />
          <span>10 pts exact over prediction · 3 pts adjacent bucket</span>
        </div>
      </Card>

      {/* Right: Auth form */}
      <Card padding="lg" className="flex flex-col justify-center">
        <div className="mb-5">
          <h2 className="font-display text-2xl font-bold text-[var(--text)]">
            {mode === "signup" ? "Create your account" : "Welcome back"}
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {mode === "signup"
              ? "Takes less than 20 seconds to join live predictions & chat."
              : "Sign in to continue following the match."}
          </p>
        </div>

        <Tabs
          ariaLabel="Authentication mode"
          activeId={mode}
          onChange={switchMode}
          items={[
            { id: "login", label: "Log in" },
            { id: "signup", label: "Sign up" },
          ]}
          className="mb-5"
        />

        {serverError && (
          <div className="mb-4">
            <ErrorState message={serverError} />
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {mode === "signup" && (
            <Input
              label="Full name"
              type="text"
              autoComplete="name"
              placeholder="Rohit Fan"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={fieldErrors.name}
            />
          )}

          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="fan@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
          />

          <Input
            label="Password"
            type={showPassword ? "text" : "password"}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            placeholder="At least 6 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            rightSlot={
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
              >
                <EyeIcon off={showPassword} />
              </button>
            }
          />

          <Button type="submit" loading={loading} size="lg" className="w-full">
            {mode === "signup" ? "Create account" : "Sign in"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
