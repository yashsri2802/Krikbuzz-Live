import { ReactNode } from "react";

interface ToggleProps {
  pressed: boolean;
  onToggle: () => void;
  label: string;
  children: ReactNode;
  className?: string;
}

export function Toggle({ pressed, onToggle, label, children, className = "" }: ToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onToggle}
      className={`inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
        pressed
          ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)]"
          : "border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
      } ${className}`}
    >
      {children}
    </button>
  );
}
