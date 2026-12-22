import { useCallback, useEffect, useRef, useState } from "react";
import { fetchChatHistory, postChatMessage } from "../services/chatService";

const MAX_DISPLAY_MESSAGES = 200;

/**
 * Manages fan chat history, sending, rate-limit cooldown, moderation errors,
 * and deduplicated real-time updates through the EXISTING LiveMatch WebSocket.
 */
export const useChat = (matchId = "demo", authUser = null) => {
  const [messages, setMessages] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [sendFeedback, setSendFeedback] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [nextBefore, setNextBefore] = useState(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const isMountedRef = useRef(true);
  const seenIdsRef = useRef(new Set());
  const sendingRef = useRef(false);
  const cooldownTimerRef = useRef(null);

  const stopCooldownTimer = useCallback(() => {
    if (cooldownTimerRef.current) {
      clearInterval(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
  }, []);

  const startCooldown = useCallback(
    (seconds) => {
      stopCooldownTimer();
      const safeSec = Math.max(1, Math.ceil(Number(seconds) || 1));
      setCooldownSeconds(safeSec);

      cooldownTimerRef.current = setInterval(() => {
        setCooldownSeconds((prev) => {
          if (prev <= 1) {
            stopCooldownTimer();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    },
    [stopCooldownTimer]
  );

  const mergeMessages = useCallback((incoming, { prepend = false } = {}) => {
    if (!Array.isArray(incoming) || incoming.length === 0) return 0;

    const fresh = [];
    for (const msg of incoming) {
      if (!msg?.messageId || seenIdsRef.current.has(msg.messageId)) {
        continue;
      }
      seenIdsRef.current.add(msg.messageId);
      fresh.push(msg);
    }

    if (fresh.length === 0) return 0;

    setMessages((prev) => {
      const combined = prepend ? [...fresh, ...prev] : [...prev, ...fresh];
      combined.sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
          String(a.messageId).localeCompare(String(b.messageId))
      );
      if (prepend) {
        return combined;
      }
      return combined.slice(-MAX_DISPLAY_MESSAGES);
    });

    return fresh.length;
  }, []);

  const loadRecent = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }

      try {
        const res = await fetchChatHistory(matchId, { limit: 50 });
        if (!isMountedRef.current) return;

        if (!silent) {
          seenIdsRef.current = new Set();
          setMessages([]);
          setHasMore(Boolean(res.pagination?.hasMore));
          setNextBefore(res.pagination?.nextBefore || null);
        }

        mergeMessages(res.messages || []);
        if (res.currentUser) {
          setCurrentUser(res.currentUser);
        }
        setError(null);
      } catch (err) {
        if (!isMountedRef.current) return;
        setError(
          err.response?.data?.message ||
            err.message ||
            "Unable to load fan chat."
        );
      } finally {
        if (isMountedRef.current && !silent) {
          setLoading(false);
        }
      }
    },
    [matchId, mergeMessages]
  );

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMore || !nextBefore) return;
    setLoadingOlder(true);

    try {
      const res = await fetchChatHistory(matchId, {
        limit: 50,
        before: nextBefore,
      });
      if (!isMountedRef.current) return;

      mergeMessages(res.messages || [], { prepend: true });
      setHasMore(Boolean(res.pagination?.hasMore));
      setNextBefore(res.pagination?.nextBefore || null);
    } catch (err) {
      if (!isMountedRef.current) return;
      setSendFeedback({
        type: "error",
        message:
          err.response?.data?.message || "Could not load older chat messages.",
      });
    } finally {
      if (isMountedRef.current) {
        setLoadingOlder(false);
      }
    }
  }, [hasMore, loadingOlder, matchId, mergeMessages, nextBefore]);

  useEffect(() => {
    isMountedRef.current = true;
    seenIdsRef.current = new Set();
    setMessages([]);
    setError(null);
    setSendFeedback(null);
    setHasMore(false);
    setNextBefore(null);
    setCooldownSeconds(0);

    void loadRecent({ silent: false });

    return () => {
      isMountedRef.current = false;
      stopCooldownTimer();
    };
  }, [loadRecent, stopCooldownTimer]);

  const authUserId = authUser?.id || null;
  useEffect(() => {
    if (authUser) {
      setCurrentUser({
        userId: authUser.id,
        userName: authUser.name,
        role: authUser.role,
      });
    } else if (!authUserId) {
      setCurrentUser(null);
      setSendFeedback(null);
      setCooldownSeconds(0);
      stopCooldownTimer();
    }
  }, [authUser, authUserId, stopCooldownTimer]);

  const sendMessage = useCallback(
    async (text) => {
      if (sendingRef.current) return { ok: false };

      const trimmed = String(text || "").trim();
      if (!trimmed) {
        setSendFeedback({
          type: "error",
          message: "Please enter a message before sending.",
        });
        return { ok: false };
      }

      if (trimmed.length > 300) {
        setSendFeedback({
          type: "error",
          message: "Messages cannot exceed 300 characters.",
        });
        return { ok: false };
      }

      sendingRef.current = true;
      setSending(true);
      setSendFeedback(null);

      try {
        const res = await postChatMessage(matchId, trimmed);
        if (!isMountedRef.current) return { ok: false };

        if (res.message) {
          // Deduplicated by messageId so the subsequent WS echo never duplicates
          mergeMessages([res.message]);
        }
        return { ok: true, message: res.message };
      } catch (err) {
        if (!isMountedRef.current) return { ok: false };

        const status = err.response?.status;
        const data = err.response?.data;

        if (status === 429) {
          const retrySec = data?.retryAfterSeconds || 10;
          startCooldown(retrySec);
          setSendFeedback({
            type: "rate_limit",
            message:
              data?.message ||
              `Rate limit reached (5 messages / 10s). Try again in ${retrySec}s.`,
          });
        } else if (status === 422) {
          setSendFeedback({
            type: "moderation",
            message:
              data?.message ||
              "Message blocked by chat moderation. Please keep chat respectful.",
          });
        } else {
          setSendFeedback({
            type: "error",
            message:
              data?.message || err.message || "Failed to send chat message.",
          });
        }
        return { ok: false, status };
      } finally {
        sendingRef.current = false;
        if (isMountedRef.current) {
          setSending(false);
        }
      }
    },
    [matchId, mergeMessages, startCooldown]
  );

  /**
   * Handles real-time `chat` and `replay_complete` events from LiveMatch's single WebSocket.
   */
  const handleWsEvent = useCallback(
    (msg) => {
      if (!isMountedRef.current || !msg?.type) return;

      if (msg.type === "chat" && msg.messageId) {
        mergeMessages([msg]);
        return;
      }

      if (msg.type === "replay_complete") {
        // Recover any missed chat messages after WebSocket reconnection
        void loadRecent({ silent: true });
      }
    },
    [loadRecent, mergeMessages]
  );

  const clearFeedback = useCallback(() => {
    setSendFeedback(null);
  }, []);

  return {
    messages,
    currentUser,
    loading,
    loadingOlder,
    sending,
    error,
    sendFeedback,
    hasMore,
    cooldownSeconds,
    sendMessage,
    loadOlder,
    refresh: loadRecent,
    clearFeedback,
    handleWsEvent,
  };
};
