import { ReactNode } from "react";

export type BadgeTone = "neutral" | "accent" | "warn" | "danger" | "info";

interface BadgeProps {
  tone?: BadgeTone;
  pulse?: boolean;
  className?: string;
  children: ReactNode;
}

const TONE_STYLES: Record<BadgeTone, string> = {
  neutral: "bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]",
  accent: "bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent)]/30",
  warn: "bg-[var(--warn-soft)] text-[var(--warn-text)] border-[var(--warn)]/30",
  danger: "bg-[var(--danger-soft)] text-[var(--danger-text)] border-[var(--danger)]/30",
  info: "bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30",
};

export function Badge({ tone = "neutral", pulse = false, className = "", children }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-wide ${TONE_STYLES[tone]} ${className}`}
    >
      {pulse && (
        <span className="kb-live-dot h-2 w-2 rounded-full bg-current" aria-hidden="true" />
      )}
      {children}
    </span>
  );
}
