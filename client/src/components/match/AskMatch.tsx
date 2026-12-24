import { FormEvent, memo, useState } from "react";
import { MicIcon, SparkleIcon } from "../Icons";
import { Badge, Button, Card, ErrorState, Input } from "../ui";
import { api } from "../../lib/api";
import { AskResponse } from "../../lib/types";

interface AskMatchProps {
  matchId: string;
}

const SUGGESTIONS = [
  "Who is the top scorer?",
  "What is the run rate?",
  "Who is the top bowler?",
  "How many boundaries?",
];

export const AskMatch = memo(function AskMatch({ matchId }: AskMatchProps) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AskResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  async function submitQuestion(raw: string) {
    const q = raw.trim();
    if (!q) return;
    setQuestion(q);
    setError(null);
    setLoading(true);
    try {
      const data = await api.askMatch(matchId, q);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not answer question.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  function startVoice() {
    type RecCtor = new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
    };
    const win = window as unknown as {
      SpeechRecognition?: RecCtor;
      webkitSpeechRecognition?: RecCtor;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Voice input is not supported in this browser. Try Chrome or Edge.");
      return;
    }

    setError(null);
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript.trim()) {
        void submitQuestion(transcript);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setError("Could not capture voice input. Please try again.");
    };
    rec.onend = () => setListening(false);
    rec.start();
  }

  return (
    <Card padding="md" aria-label="Ask the match AI">
      <div className="mb-1 flex items-center gap-2">
        <span className="text-[var(--accent-text)]">
          <SparkleIcon className="h-4 w-4" />
        </span>
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text)]">
          Ask the Match
        </h2>
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        Grounded strictly in stored ball-by-ball data. Out-of-scope questions are refused.
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void submitQuestion(q)}
            className="min-h-[36px] cursor-pointer rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-xs text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
          >
            {q}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex items-end gap-2">
        <Input
          label="Your question"
          placeholder="Ask about score, wickets, extras..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <Button
          type="button"
          variant={listening ? "danger" : "secondary"}
          onClick={startVoice}
          disabled={listening || loading}
          aria-label="Ask using voice"
        >
          <MicIcon />
          <span className="hidden sm:inline">{listening ? "Listening..." : "Mic"}</span>
        </Button>
        <Button type="submit" loading={loading} disabled={!question.trim()}>
          Ask
        </Button>
      </form>

      {error && (
        <div className="mt-3">
          <ErrorState message={error} />
        </div>
      )}

      {result && (
        <div
          aria-live="polite"
          className={`mt-4 rounded-xl border p-4 ${
            result.refused
              ? "border-[var(--warn)]/35 bg-[var(--warn-soft)]"
              : "border-[var(--accent)]/35 bg-[var(--accent-soft)]"
          }`}
        >
          <div className="mb-1.5 flex items-center gap-2">
            <Badge tone={result.refused ? "warn" : "accent"}>
              {result.refused ? "Refused (out of scope)" : `Source: ${result.intent}`}
            </Badge>
            <span className="text-[11px] text-[var(--text-muted)]">
              Postgres ball-by-ball data
            </span>
          </div>
          <p className="text-sm text-[var(--text)]">{result.answer}</p>
        </div>
      )}
    </Card>
  );
});
