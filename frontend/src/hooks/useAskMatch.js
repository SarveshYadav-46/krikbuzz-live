import { useCallback, useRef, useState } from "react";
import { askMatchQuestion } from "../services/aiService";

/**
 * Hook for Ask the Match AI assistant (Part 6).
 */
export const useAskMatch = (matchId = "demo") => {
  const [answer, setAnswer] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]);
  const inFlightRef = useRef(false);

  const ask = useCallback(
    async (question) => {
      if (inFlightRef.current) return { ok: false };

      const trimmed = String(question || "").trim();
      if (!trimmed) {
        setError("Please enter a question about the match.");
        return { ok: false };
      }
      if (trimmed.length > 250) {
        setError("Questions cannot exceed 250 characters.");
        return { ok: false };
      }

      inFlightRef.current = true;
      setLoading(true);
      setError(null);

      try {
        const res = await askMatchQuestion(matchId, trimmed);
        const entry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          question: trimmed,
          answer: res.answer,
          intent: res.intent,
          supported: res.supported !== false,
          classifier: res.classifier || "fallback",
          askedAt: new Date().toISOString(),
        };
        setAnswer(entry);
        setHistory((prev) => [entry, ...prev].slice(0, 6));
        return { ok: true, entry };
      } catch (err) {
        const message =
          err.response?.data?.message ||
          err.message ||
          "Unable to answer your question right now.";
        setError(message);
        return { ok: false, error: message };
      } finally {
        inFlightRef.current = false;
        setLoading(false);
      }
    },
    [matchId]
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    answer,
    history,
    loading,
    error,
    ask,
    clearError,
  };
};
