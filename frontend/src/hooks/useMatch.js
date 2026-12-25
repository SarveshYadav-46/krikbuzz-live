import { useCallback, useEffect, useRef, useState } from "react";
import { fetchMatchBalls, fetchMatchById } from "../services/matchService";
import {
  loadCachedScorecard,
  saveCachedScorecard,
} from "../utils/offlineCache";
import { useWebSocket } from "./useWebSocket";

const MAX_DISPLAY_BALLS = 240;

/**
 * Loads initial match data via REST, then streams real-time ball updates over
 * WebSocket (`/ws?matchId=<id>&since=<lastSeq>`).
 * - Guarantees no gap between initial REST load and WS subscription
 * - Ignores duplicate deliveries & detects missing sequence numbers
 * - Preserves last known scoreboard while disconnected/reconnecting
 */
export const useMatch = (matchId = "demo", { onEvent } = {}) => {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [wsEnabled, setWsEnabled] = useState(false);
  const [isUsingCache, setIsUsingCache] = useState(false);
  const [isBrowserOnline, setIsBrowserOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set());
  const isMountedRef = useRef(true);
  const catchingUpRef = useRef(false);
  const onEventRef = useRef(onEvent);
  const matchRef = useRef(null);
  const ballsRef = useRef([]);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  const setAndCacheMatch = useCallback(
    (nextMatch) => {
      matchRef.current = nextMatch;
      setMatch(nextMatch);
      if (nextMatch) {
        saveCachedScorecard(matchId, nextMatch, ballsRef.current);
      }
    },
    [matchId]
  );

  const mergeBalls = useCallback(
    (incomingBalls) => {
      if (!Array.isArray(incomingBalls) || incomingBalls.length === 0) {
        return 0;
      }

      const fresh = [];
      for (const ball of incomingBalls) {
        if (!Number.isInteger(ball?.seq) || seenSeqsRef.current.has(ball.seq)) {
          continue;
        }
        seenSeqsRef.current.add(ball.seq);
        fresh.push(ball);
        if (ball.seq > lastSeqRef.current) {
          lastSeqRef.current = ball.seq;
        }
      }

      if (fresh.length === 0) return 0;

      setBalls((prev) => {
        const merged = [...prev, ...fresh];
        merged.sort((a, b) => a.seq - b.seq);
        const sliced = merged.slice(-MAX_DISPLAY_BALLS);
        ballsRef.current = sliced;
        if (matchRef.current) {
          saveCachedScorecard(matchId, matchRef.current, sliced);
        }
        return sliced;
      });

      return fresh.length;
    },
    [matchId]
  );

  const catchUpGap = useCallback(async () => {
    if (catchingUpRef.current) return;
    catchingUpRef.current = true;
    try {
      const [latestMatch, missingBalls] = await Promise.all([
        fetchMatchById(matchId),
        fetchMatchBalls(matchId, lastSeqRef.current),
      ]);
      if (!isMountedRef.current) return;
      mergeBalls(missingBalls);
      if (latestMatch) {
        setAndCacheMatch(latestMatch);
      }
      setLastUpdated(new Date());
    } catch {
      // Keep last known state; WS reconnect will replay any missed deliveries
    } finally {
      catchingUpRef.current = false;
    }
  }, [matchId, mergeBalls, setAndCacheMatch]);

  const loadInitialState = useCallback(async () => {
    setLoading(true);
    setError(null);
    setWsEnabled(false);

    try {
      // Fetch balls from 0 and match snapshot in parallel
      const [matchData, initialBalls] = await Promise.all([
        fetchMatchById(matchId),
        fetchMatchBalls(matchId, 0),
      ]);

      if (!isMountedRef.current) return;

      seenSeqsRef.current = new Set();
      lastSeqRef.current = 0;

      const sanitized = Array.isArray(initialBalls) ? initialBalls : [];
      for (const ball of sanitized) {
        if (Number.isInteger(ball?.seq)) {
          seenSeqsRef.current.add(ball.seq);
          if (ball.seq > lastSeqRef.current) {
            lastSeqRef.current = ball.seq;
          }
        }
      }

      // Guard against REST race: if match.lastSeq > last fetched ball seq,
      // keep lastSeqRef at the highest verified ball so WS replays the gap.
      const sortedBalls = [...sanitized]
        .sort((a, b) => a.seq - b.seq)
        .slice(-MAX_DISPLAY_BALLS);
      ballsRef.current = sortedBalls;
      matchRef.current = matchData;
      setMatch(matchData);
      setBalls(sortedBalls);
      setLastUpdated(new Date());
      setIsUsingCache(false);
      setError(null);
      setWsEnabled(true);
      saveCachedScorecard(matchId, matchData, sortedBalls);
    } catch (err) {
      if (!isMountedRef.current) return;
      const cached = loadCachedScorecard(matchId);
      if (cached?.match) {
        const cachedBalls = cached.balls || [];
        matchRef.current = cached.match;
        ballsRef.current = cachedBalls;
        setMatch(cached.match);
        setBalls(cachedBalls);
        setLastUpdated(new Date(cached.cachedAt));
        setIsUsingCache(true);
        for (const ball of cachedBalls) {
          if (Number.isInteger(ball?.seq)) {
            seenSeqsRef.current.add(ball.seq);
            if (ball.seq > lastSeqRef.current) {
              lastSeqRef.current = ball.seq;
            }
          }
        }
      }
      const message =
        err.response?.data?.message ||
        err.message ||
        "Unable to load live match data.";
      setError(message);
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [matchId]);

  useEffect(() => {
    isMountedRef.current = true;
    lastSeqRef.current = 0;
    seenSeqsRef.current = new Set();
    matchRef.current = null;
    ballsRef.current = [];
    setMatch(null);
    setBalls([]);
    setError(null);

    void loadInitialState();

    return () => {
      isMountedRef.current = false;
    };
  }, [loadInitialState]);

  const handleWsMessage = useCallback(
    (msg) => {
      if (!isMountedRef.current || !msg?.type) return;

      if (msg.type === "ball") {
        const seq = msg.seq;
        if (!Number.isInteger(seq) || seq < 1) return;

        // Ignore duplicates already applied from REST or prior replay/broadcast
        if (seenSeqsRef.current.has(seq) || seq <= lastSeqRef.current) {
          return;
        }

        // Detect missing sequence gap and trigger targeted REST catch-up
        const expectedSeq = lastSeqRef.current + 1;
        const hasGap = lastSeqRef.current > 0 && seq > expectedSeq;

        const { type: _type, match: msgMatch, replay: _replay, emittedAt: _emittedAt, ...ballData } =
          msg;

        mergeBalls([ballData]);
        setLastUpdated(new Date());
        setIsUsingCache(false);

        if (msgMatch) {
          setAndCacheMatch(msgMatch);
        } else if (ballData.scoreboard) {
          // Immediately reflect score snapshot from replayed ball while full stats sync
          setMatch((prev) => {
            if (!prev) return prev;
            const next = {
              ...prev,
              totalRuns: ballData.scoreboard.totalRuns,
              wickets: ballData.scoreboard.wickets,
              legalBalls: ballData.scoreboard.legalBalls,
              overs: ballData.scoreboard.overs,
              runRate: ballData.scoreboard.runRate,
              battingTeam: ballData.scoreboard.battingTeam,
              bowlingTeam: ballData.scoreboard.bowlingTeam,
              innings: ballData.scoreboard.innings,
              inningsId: ballData.scoreboard.inningsId,
              striker: ballData.scoreboard.striker,
              nonStriker: ballData.scoreboard.nonStriker,
              currentBowler: ballData.scoreboard.currentBowler ?? prev.currentBowler ?? null,
              lastSeq: Math.max(prev.lastSeq || 0, seq),
            };
            matchRef.current = next;
            saveCachedScorecard(matchId, next, ballsRef.current);
            return next;
          });
        }

        if (hasGap) {
          void catchUpGap();
        }
        if (typeof onEventRef.current === "function") {
          onEventRef.current(msg);
        }
        return;
      }

      if (msg.type === "commentary_update" && Number.isInteger(msg.seq)) {
        // Update matching ball's commentary in place without altering order or lastSeq
        setBalls((prev) => {
          const updated = prev.map((ball) =>
            ball.seq === msg.seq
              ? {
                  ...ball,
                  commentary: msg.commentary,
                  commentarySource: msg.commentarySource,
                  commentaryProvider: msg.commentaryProvider ?? null,
                  commentaryStatus: msg.commentaryStatus,
                }
              : ball
          );
          ballsRef.current = updated;
          if (matchRef.current) {
            saveCachedScorecard(matchId, matchRef.current, updated);
          }
          return updated;
        });
        return;
      }

      if (msg.type === "replay_complete") {
        // After reconnecting and replaying missed balls, refresh match scorecard once
        if (msg.replayedCount > 0) {
          void fetchMatchById(matchId)
            .then((latestMatch) => {
              if (isMountedRef.current && latestMatch) {
                setAndCacheMatch(latestMatch);
                setLastUpdated(new Date());
              }
            })
            .catch(() => {
              // Keep last known scorecard if transient failure
            });
        }
        if (typeof onEventRef.current === "function") {
          onEventRef.current(msg);
        }
        return;
      }

      // Forward prediction_window, prediction_result, leaderboard_update, etc.
      if (typeof onEventRef.current === "function") {
        onEventRef.current(msg);
      }
    },
    [catchUpGap, matchId, mergeBalls, setAndCacheMatch]
  );

  const getSince = useCallback(() => lastSeqRef.current, []);

  const {
    status: connectionStatus,
    reconnectAttempt,
    lastError: wsError,
    reconnectNow,
  } = useWebSocket({
    matchId,
    enabled: wsEnabled,
    getSince,
    onMessage: handleWsMessage,
  });

  const retry = useCallback(() => {
    if (!match || isUsingCache) {
      void loadInitialState();
    } else {
      reconnectNow();
    }
  }, [isUsingCache, loadInitialState, match, reconnectNow]);

  // Automatically recover and reconnect when browser connectivity returns
  useEffect(() => {
    const handleOnline = () => {
      setIsBrowserOnline(true);
      if (isUsingCache || !wsEnabled) {
        void loadInitialState();
      } else {
        reconnectNow();
      }
    };
    const handleOffline = () => {
      setIsBrowserOnline(false);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [isUsingCache, loadInitialState, reconnectNow, wsEnabled]);

  return {
    match,
    balls,
    loading,
    error,
    lastUpdated,
    connectionStatus,
    reconnectAttempt,
    wsError,
    isUsingCache,
    isBrowserOnline,
    retry,
  };
};
