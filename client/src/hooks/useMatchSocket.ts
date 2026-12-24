import { useEffect, useRef, useState } from "react";
import {
  BallRecord,
  ChatMessage,
  ConnectionState,
  InningsSummary,
  LeaderboardEntry,
  Scoreboard,
} from "../lib/types";

export interface UseMatchSocketOptions {
  matchId: string;
  initialSeq?: number;
  onBall: (ball: BallRecord, scoreboard?: Scoreboard, isRecovery?: boolean) => void;
  onChat?: (message: ChatMessage) => void;
  onLeaderboard?: (entries: LeaderboardEntry[]) => void;
  onCommentary?: (seq: number, commentary: string) => void;
  onSummary?: (summary: InningsSummary) => void;
  onRecovered?: (count: number) => void;
}

export function useMatchSocket(options: UseMatchSocketOptions) {
  const { matchId } = options;
  const [status, setStatus] = useState<ConnectionState>(() =>
    navigator.onLine ? "connecting" : "offline"
  );

  const lastSeqRef = useRef(options.initialSeq ?? 0);
  const seenRef = useRef<Set<number>>(new Set());
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  useEffect(() => {
    if (typeof options.initialSeq === "number" && options.initialSeq > lastSeqRef.current) {
      lastSeqRef.current = options.initialSeq;
    }
  }, [options.initialSeq]);

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let isReconnect = false;
    let recoveryCount = 0;
    let recoveryFlushTimer: number | null = null;

    const handleOnline = () => {
      if (active) connect();
    };
    const handleOffline = () => {
      if (active) setStatus("offline");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    function connect() {
      if (!active) return;
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      if (!navigator.onLine) {
        setStatus("offline");
        return;
      }

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      setStatus(isReconnect ? "reconnecting" : "connecting");

      ws = new WebSocket(url);

      ws.onopen = () => {
        if (!active) return;
        setStatus("live");
        if (isReconnect) {
          recoveryCount = 0;
          if (recoveryFlushTimer !== null) window.clearTimeout(recoveryFlushTimer);
          recoveryFlushTimer = window.setTimeout(() => {
            if (active && recoveryCount > 0) {
              callbacksRef.current.onRecovered?.(recoveryCount);
              recoveryCount = 0;
            }
          }, 350);
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "ball" && msg.ball) {
            const ball: BallRecord = msg.ball;
            if (!seenRef.current.has(ball.seq)) {
              seenRef.current.add(ball.seq);
              if (seenRef.current.size > 300) {
                const first = seenRef.current.values().next().value;
                if (first !== undefined) seenRef.current.delete(first);
              }
              if (ball.seq > lastSeqRef.current) lastSeqRef.current = ball.seq;
              const isRecovery = isReconnect && !msg.scoreboard;
              if (isRecovery) recoveryCount += 1;
              callbacksRef.current.onBall(ball, msg.scoreboard, isRecovery);
            }
          } else if (msg.type === "chat" && msg.message) {
            callbacksRef.current.onChat?.(msg.message);
          } else if (msg.type === "leaderboard" && Array.isArray(msg.leaderboard)) {
            callbacksRef.current.onLeaderboard?.(msg.leaderboard);
          } else if (msg.type === "commentary" && typeof msg.seq === "number") {
            callbacksRef.current.onCommentary?.(msg.seq, msg.commentary);
          } else if (msg.type === "summary" && msg.summary) {
            callbacksRef.current.onSummary?.(msg.summary);
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (!active) return;
        isReconnect = true;
        setStatus(navigator.onLine ? "reconnecting" : "offline");
        if (retryTimer !== null) window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(connect, 1500);
      };
    }

    connect();

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (recoveryFlushTimer !== null) window.clearTimeout(recoveryFlushTimer);
      ws?.close();
    };
  }, [matchId]);

  return { status, lastSeqRef };
}
