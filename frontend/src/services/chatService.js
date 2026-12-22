import api from "./api";

/**
 * Fetches paginated, accepted-only chat history (chronological oldest -> newest).
 */
export const fetchChatHistory = async (
  matchId = "demo",
  { limit = 50, before = null } = {}
) => {
  const params = { limit };
  if (before) {
    params.before = before;
  }
  const response = await api.get(
    `/api/matches/${encodeURIComponent(matchId)}/chat`,
    { params }
  );
  return response.data;
};

/**
 * Posts a new chat message via POST /api/matches/:id/chat.
 * Exact contract: { text } (identity resolved strictly server-side).
 */
export const postChatMessage = async (matchId = "demo", text) => {
  const response = await api.post(
    `/api/matches/${encodeURIComponent(matchId)}/chat`,
    { text }
  );
  return response.data;
};
