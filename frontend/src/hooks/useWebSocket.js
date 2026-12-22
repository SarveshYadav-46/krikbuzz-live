import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../services/api";

const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 15000;
const CLIENT_PING_INTERVAL_MS = 25000;

/**
 * Resolves the WebSocket endpoint URL supporting both `ws://` (local) and `wss://` (production).
 */
export function resolveWebSocketUrl(matchId, since = 0) {
  const configured = import.meta.env.VITE_WS_URL?.trim();
  let baseUrl = configured;

  if (!baseUrl) {
    try {
      const apiUrl = new URL(API_BASE_URL);
      const wsProtocol = apiUrl.protocol === "https:" ? "wss:" : "ws:";
      baseUrl = `${wsProtocol}//${apiUrl.host}/ws`;
    } catch {
      const wsProtocol =
        typeof window !== "undefined" && window.location.protocol === "https:"
          ? "wss:"
          : "ws:";
      const host =
        typeof window !== "undefined" ? window.location.host : "localhost:5000";
      baseUrl = `${wsProtocol}//${host}/ws`;
    }
  } else if (
    typeof window !== "undefined" &&
    window.location.protocol === "https:" &&
    baseUrl.startsWith("ws://")
  ) {
    // Automatically upgrade ws:// to wss:// when served over HTTPS to prevent mixed-content blocks
    baseUrl = `wss://${baseUrl.slice("ws://".length)}`;
  }

  const url = new URL(baseUrl);
  url.searchParams.set("matchId", matchId);
  url.searchParams.set("since", String(Math.max(0, Math.floor(since || 0))));
  return url.toString();
}

/**
 * Reusable WebSocket hook with:
 * - Exponential backoff reconnection (with jitter)
 * - Dynamic `since` sequence tracking on reconnect
 * - React StrictMode double-mount safety (no duplicate connections)
 * - Clean unmount teardown of socket & timers
 */
export const useWebSocket = ({
  matchId,
  enabled = true,
  getSince,
  onMessage,
} = {}) => {
  const [status, setStatus] = useState("disconnected"); // "connecting" | "connected" | "reconnecting" | "disconnected"
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [lastError, setLastError] = useState(null);

  const socketRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const pingTimerRef = useRef(null);
  const attemptRef = useRef(0);
  const disposedRef = useRef(false);
  const hasConnectedRef = useRef(false);

  // Keep latest callbacks in refs so parent renders never reopen the WebSocket
  const onMessageRef = useRef(onMessage);
  const getSinceRef = useRef(getSince);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    getSinceRef.current = getSince;
  }, [getSince]);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    if (disposedRef.current || !enabled || !matchId) {
      return;
    }

    // Prevent duplicate concurrent connections (e.g. StrictMode / rapid retry)
    if (
      socketRef.current &&
      (socketRef.current.readyState === WebSocket.OPEN ||
        socketRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    clearTimers();

    const since =
      typeof getSinceRef.current === "function" ? getSinceRef.current() : 0;
    const url = resolveWebSocketUrl(matchId, since);

    setStatus(hasConnectedRef.current || attemptRef.current > 0 ? "reconnecting" : "connecting");

    let ws;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      setLastError(err.message || "Failed to initialize WebSocket.");
      setStatus("disconnected");
      return;
    }

    socketRef.current = ws;

    ws.onopen = () => {
      if (disposedRef.current || socketRef.current !== ws) {
        ws.close(1000, "Stale mount");
        return;
      }

      hasConnectedRef.current = true;
      attemptRef.current = 0;
      setReconnectAttempt(0);
      setLastError(null);
      setStatus("connected");

      // Lightweight app-level heartbeat keepalive
      pingTimerRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ type: "ping", ts: Date.now() }));
          } catch {
            // Connection close handler will trigger reconnection
          }
        }
      }, CLIENT_PING_INTERVAL_MS);
    };

    ws.onmessage = (event) => {
      if (disposedRef.current || socketRef.current !== ws) return;

      try {
        const data = JSON.parse(event.data);
        if (data?.type === "pong") return;
        if (data?.type === "error") {
          setLastError(data.message || "WebSocket server error.");
        }
        if (typeof onMessageRef.current === "function") {
          onMessageRef.current(data);
        }
      } catch {
        // Ignore non-JSON frames safely
      }
    };

    ws.onerror = () => {
      if (disposedRef.current || socketRef.current !== ws) return;
      setLastError("WebSocket connection interrupted.");
    };

    ws.onclose = (event) => {
      if (pingTimerRef.current) {
        clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }

      if (socketRef.current === ws) {
        socketRef.current = null;
      }

      if (disposedRef.current) {
        setStatus("disconnected");
        return;
      }

      // Do not loop forever on invalid match/param policy closures (1008)
      if (event.code === 1008) {
        setStatus("disconnected");
        setLastError(event.reason || "Connection rejected by server.");
        return;
      }

      attemptRef.current += 1;
      const attempt = attemptRef.current;
      const exponential = Math.min(
        MAX_BACKOFF_MS,
        BASE_BACKOFF_MS * Math.pow(2, attempt - 1)
      );
      const jitter = Math.round(exponential * (Math.random() * 0.2 - 0.1));
      const delayMs = Math.max(500, exponential + jitter);

      setReconnectAttempt(attempt);
      setStatus("reconnecting");

      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        connect();
      }, delayMs);
    };
  }, [clearTimers, enabled, matchId]);

  useEffect(() => {
    disposedRef.current = false;
    hasConnectedRef.current = false;
    attemptRef.current = 0;
    setReconnectAttempt(0);
    setLastError(null);

    if (!enabled || !matchId) {
      setStatus("disconnected");
      return undefined;
    }

    connect();

    return () => {
      disposedRef.current = true;
      clearTimers();

      const activeSocket = socketRef.current;
      socketRef.current = null;
      if (activeSocket) {
        activeSocket.onopen = null;
        activeSocket.onmessage = null;
        activeSocket.onerror = null;
        activeSocket.onclose = null;
        if (
          activeSocket.readyState === WebSocket.OPEN ||
          activeSocket.readyState === WebSocket.CONNECTING
        ) {
          activeSocket.close(1000, "Component unmounted");
        }
      }
    };
  }, [clearTimers, connect, enabled, matchId]);

  const reconnectNow = useCallback(() => {
    if (disposedRef.current || !enabled || !matchId) return;
    clearTimers();
    attemptRef.current = 0;
    setReconnectAttempt(0);

    const existing = socketRef.current;
    socketRef.current = null;
    if (existing) {
      existing.onclose = null;
      existing.close(1000, "Manual reconnect");
    }

    connect();
  }, [clearTimers, connect, enabled, matchId]);

  return {
    status,
    reconnectAttempt,
    lastError,
    reconnectNow,
  };
};
