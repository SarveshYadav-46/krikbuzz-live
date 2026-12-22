import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "krikbuzz_wicket_alerts_enabled";

/**
 * Optional IN-APP wicket alert controller (clearly distinguished from background Web Push).
 * Deduplicates by ball `seq` so replay/reconnect never fires duplicate notifications.
 */
export const useWicketAlerts = () => {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [alert, setAlert] = useState(null);

  const alertedSeqsRef = useRef(new Set());
  const dismissTimerRef = useRef(null);

  const toggle = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const dismiss = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    setAlert(null);
  }, []);

  const notifyBall = useCallback(
    (ball) => {
      if (!enabled || !ball?.isWicket || ball.replay === true) return;
      if (!Number.isInteger(ball.seq) || alertedSeqsRef.current.has(ball.seq)) {
        return;
      }

      alertedSeqsRef.current.add(ball.seq);

      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
      }

      setAlert({
        seq: ball.seq,
        batter: ball.batter,
        over: `${ball.over}.${ball.ball}`,
        score: `${ball.scoreboard?.battingTeam || ""} ${ball.scoreboard?.totalRuns ?? 0}/${ball.scoreboard?.wickets ?? 0}`,
      });

      dismissTimerRef.current = setTimeout(() => {
        setAlert(null);
        dismissTimerRef.current = null;
      }, 6000);
    },
    [enabled]
  );

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  return {
    enabled,
    alert,
    toggle,
    dismiss,
    notifyBall,
  };
};
