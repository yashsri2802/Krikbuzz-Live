import { InputHTMLAttributes, ReactNode, useId } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string | null;
  rightSlot?: ReactNode;
}

export function Input({
  label,
  error,
  rightSlot,
  id,
  className = "",
  ...rest
}: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errId = `${inputId}-error`;

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={inputId}
          className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          className={`min-h-[44px] w-full rounded-xl border bg-[var(--surface-muted)] px-3.5 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-subtle)] transition focus:border-[var(--accent)] focus:outline-none ${
            error ? "border-[var(--danger)]" : "border-[var(--border)]"
          } ${rightSlot ? "pr-11" : ""} ${className}`}
          {...rest}
        />
        {rightSlot && <div className="absolute right-1.5 flex items-center">{rightSlot}</div>}
      </div>
      {error && (
        <p id={errId} role="alert" className="mt-1 text-xs text-[var(--danger-text)]">
          {error}
        </p>
      )}
    </div>
  );
}
