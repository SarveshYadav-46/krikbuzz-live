import api from "./api";

/**
 * Sends a question to POST /api/matches/:id/ask.
 * Contract: { question } -> { answer, intent, supported, classifier }
 */
export const askMatchQuestion = async (matchId = "demo", question) => {
  const response = await api.post(
    `/api/matches/${encodeURIComponent(matchId)}/ask`,
    { question }
  );
  return response.data;
};
