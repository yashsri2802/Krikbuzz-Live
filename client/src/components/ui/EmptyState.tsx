import { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center">
      {icon && <div className="mb-2 text-[var(--text-subtle)]">{icon}</div>}
      <p className="text-sm font-semibold text-[var(--text)]">{title}</p>
      {description && (
        <p className="mt-1 max-w-xs text-xs text-[var(--text-muted)]">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
