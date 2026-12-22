import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchLeaderboard,
  fetchPredictionHistory,
  fetchPredictionWindow,
  submitMatchPrediction,
} from "../services/predictionService";

/**
 * Manages prediction window, submission, history, and live leaderboard.
 * Receives real-time updates through the EXISTING LiveMatch WebSocket connection
 * via `handleWsEvent` (no duplicate WebSocket connections created).
 */
export const usePredictions = (matchId = "demo", authUser = null) => {
  const [windowData, setWindowData] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [history, setHistory] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [submitFeedback, setSubmitFeedback] = useState(null);
  const [lastResult, setLastResult] = useState(null);

  const isMountedRef = useRef(true);
  const currentUserRef = useRef(null);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const authUserId = authUser?.id || null;
  const authUserRole = authUser?.role || null;

  const refreshAll = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }
      try {
        const [winRes, lbRes, histRes] = await Promise.all([
          fetchPredictionWindow(matchId),
          fetchLeaderboard(matchId),
          authUserId
            ? fetchPredictionHistory(matchId).catch(() => ({
                predictions: [],
                user: null,
              }))
            : Promise.resolve({ predictions: [], user: null }),
        ]);

        if (!isMountedRef.current) return;

        setWindowData(winRes);
        setLeaderboard(lbRes.leaderboard || []);
        setHistory(histRes.predictions || []);
        if (authUser) {
          setCurrentUser({
            userId: authUser.id,
            userName: authUser.name,
            role: authUser.role,
          });
        } else if (winRes.currentUser || histRes.user) {
          setCurrentUser(winRes.currentUser || histRes.user);
        } else {
          setCurrentUser(null);
        }
        setError(null);
      } catch (err) {
        if (!isMountedRef.current) return;
        const message =
          err.response?.data?.message ||
          err.message ||
          "Unable to load predictions.";
        setError(message);
      } finally {
        if (isMountedRef.current && !silent) {
          setLoading(false);
        }
      }
    },
    [authUser, authUserId, authUserRole, matchId]
  );

  useEffect(() => {
    isMountedRef.current = true;
    setWindowData(null);
    setLeaderboard([]);
    setHistory([]);
    setError(null);
    setSubmitFeedback(null);
    setLastResult(null);

    void refreshAll({ silent: false });

    return () => {
      isMountedRef.current = false;
    };
  }, [refreshAll]);

  const submit = useCallback(
    async ({ innings, over, bucket, inningsId, cycleNumber }) => {
      setSubmitting(true);
      setSubmitFeedback(null);

      try {
        const payload = { innings, over, bucket };
        if (inningsId !== undefined) payload.inningsId = inningsId;
        if (cycleNumber !== undefined) payload.cycleNumber = cycleNumber;

        const res = await submitMatchPrediction(matchId, payload);

        if (!isMountedRef.current) return { ok: false };

        setWindowData((prev) => ({
          ...(prev || {}),
          ...res.window,
          userPrediction: res.prediction,
          currentUser: prev?.currentUser || currentUserRef.current,
        }));

        setHistory((prev) => {
          const exists = prev.some((p) => p._id === res.prediction._id);
          return exists ? prev : [res.prediction, ...prev];
        });

        setSubmitFeedback({
          type: "success",
          message: `Prediction "${bucket}" locked in for Over ${over + 1} (index ${over}).`,
        });

        // Refresh leaderboard count so totalPredictions updates immediately
        void fetchLeaderboard(matchId)
          .then((lb) => {
            if (isMountedRef.current) {
              setLeaderboard(lb.leaderboard || []);
            }
          })
          .catch(() => {});

        return { ok: true, prediction: res.prediction };
      } catch (err) {
        if (!isMountedRef.current) return { ok: false };
        const message =
          err.response?.data?.message ||
          err.message ||
          "Failed to submit prediction.";
        setSubmitFeedback({ type: "error", message });

        // Sync window in case the over just locked
        void fetchPredictionWindow(matchId)
          .then((freshWindow) => {
            if (isMountedRef.current) {
              setWindowData(freshWindow);
            }
          })
          .catch(() => {});

        return { ok: false, error: message };
      } finally {
        if (isMountedRef.current) {
          setSubmitting(false);
        }
      }
    },
    [matchId]
  );

  /**
   * Handles real-time events forwarded from the single LiveMatch WebSocket.
   */
  const handleWsEvent = useCallback(
    (msg) => {
      if (!isMountedRef.current || !msg?.type) return;

      if (msg.type === "prediction_window" && msg.window) {
        setWindowData((prev) => {
          const incoming = msg.window;
          const sameWindow =
            prev &&
            prev.inningsId === incoming.inningsId &&
            prev.over === incoming.over;

          // When the predicted upcoming over starts bowling and the window
          // rolls forward, preserve the user's pick as `activeOverPrediction`.
          const rolledToActive =
            prev &&
            prev.inningsId === incoming.inningsId &&
            prev.over === incoming.currentOver &&
            prev.userPrediction;

          // Clear previous toast when a brand new over window opens
          if (!sameWindow) {
            setSubmitFeedback(null);
          }

          return {
            ...incoming,
            userPrediction: sameWindow ? prev.userPrediction : null,
            activeOverPrediction: rolledToActive
              ? prev.userPrediction
              : sameWindow
              ? prev.activeOverPrediction
              : incoming.activeOverPrediction || null,
            currentUser: prev?.currentUser || currentUserRef.current,
          };
        });
        return;
      }

      if (msg.type === "prediction_result") {
        const myUserId = currentUserRef.current?.userId;
        const myResult = myUserId
          ? (msg.results || []).find((r) => r.userId === myUserId)
          : null;

        if (myResult) {
          setLastResult({
            over: msg.over,
            displayOver: msg.over + 1,
            actualRuns: msg.actualRuns,
            actualBucket: msg.actualBucket,
            bucket: myResult.bucket,
            points: myResult.points,
          });
        }

        // Update history rows in place when scored
        if (Array.isArray(msg.results) && msg.results.length > 0) {
          const byId = new Map(msg.results.map((r) => [String(r._id), r]));
          setHistory((prev) =>
            prev.map((item) => byId.get(String(item._id)) || item)
          );
        }
        return;
      }

      if (msg.type === "leaderboard_update") {
        setLeaderboard(msg.leaderboard || []);
        return;
      }

      if (msg.type === "replay_complete") {
        // Refresh prediction window, history, and leaderboard after WS reconnect
        void refreshAll({ silent: true });
      }
    },
    [refreshAll]
  );

  return {
    windowData,
    leaderboard,
    history,
    currentUser,
    loading,
    submitting,
    error,
    submitFeedback,
    lastResult,
    submit,
    refresh: refreshAll,
    handleWsEvent,
  };
};
