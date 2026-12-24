import { FormEvent, memo, useState } from "react";
import { ChatIcon } from "../Icons";
import { Button, Card, EmptyState, ErrorState, Input, Skeleton } from "../ui";
import { api, ApiError } from "../../lib/api";
import { ChatMessage } from "../../lib/types";

interface ChatProps {
  matchId: string;
  messages: ChatMessage[];
  loading: boolean;
  token: string | null;
  currentUserId?: string;
  onRequireAuth: () => void;
  onSessionExpired: () => void;
}

export const Chat = memo(function Chat({
  matchId,
  messages,
  loading,
  token,
  currentUserId,
  onRequireAuth,
  onSessionExpired,
}: ChatProps) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    try {
      await api.sendChat(matchId, trimmed, token);
      setText("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        setError("Session expired. Please sign in again.");
      } else {
        setError(err instanceof Error ? err.message : "Could not send message.");
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <Card padding="md" aria-label="Fan chat">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text)]">
          Fan Chat
        </h2>
        <span className="text-[11px] text-[var(--text-subtle)]">5 / 10s · Moderated</span>
      </div>

      <div
        aria-live="polite"
        className="mb-3 max-h-72 space-y-2 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3"
      >
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-3/4" />
            <Skeleton className="ml-auto h-12 w-2/3" />
          </div>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={<ChatIcon className="h-5 w-5" />}
            title="Quiet in the stands"
            description="Send the first cheer for this match."
          />
        ) : (
          messages.map((m) => {
            const mine = Boolean(currentUserId && m.userId === currentUserId);
            return (
              <div
                key={m.id}
                className={`rounded-xl border px-3 py-2 text-sm ${
                  mine
                    ? "ml-6 border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--text)]"
                    : "mr-6 border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--accent-text)]">{m.userName}</span>
                  <span>
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="mt-0.5 break-words">{m.text}</p>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <div className="mb-3">
          <ErrorState message={error} />
        </div>
      )}

      <form onSubmit={handleSend} className="flex items-end gap-2">
        <Input
          label="Chat message"
          placeholder={token ? "Cheer for your team..." : "Sign in to chat..."}
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" loading={sending} disabled={token ? !text.trim() : false}>
          Send
        </Button>
      </form>
    </Card>
  );
});
