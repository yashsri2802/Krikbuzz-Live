import { useEffect } from "react";

export interface ToastData {
  id: number;
  message: string;
  tone?: "accent" | "warn" | "danger";
}

interface ToastProps {
  toast: ToastData | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(onDismiss, 3200);
    return () => window.clearTimeout(t);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const toneClass =
    toast.tone === "danger"
      ? "border-[var(--danger)]/40 text-[var(--danger-text)]"
      : toast.tone === "warn"
        ? "border-[var(--warn)]/40 text-[var(--warn-text)]"
        : "border-[var(--accent)]/40 text-[var(--accent-text)]";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`kb-card-glass kb-fade-up fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full border px-4 py-2 text-xs font-semibold sm:bottom-6 sm:text-sm ${toneClass}`}
    >
      {toast.message}
    </div>
  );
}
