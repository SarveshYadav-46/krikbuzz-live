import api from "./api";

/**
 * Fetches all matches from GET /api/matches.
 */
export const fetchMatches = async () => {
  const response = await api.get("/api/matches");
  return response.data.matches || [];
};

/**
 * Fetches a single match from GET /api/matches/:id.
 */
export const fetchMatchById = async (matchId = "demo") => {
  const response = await api.get(`/api/matches/${encodeURIComponent(matchId)}`);
  return response.data.match;
};

/**
 * Fetches deliveries after a sequence number from GET /api/matches/:id/balls?since=<seq>.
 */
export const fetchMatchBalls = async (matchId = "demo", since = 0) => {
  const response = await api.get(
    `/api/matches/${encodeURIComponent(matchId)}/balls`,
    { params: { since } }
  );
  return response.data.balls || [];
};
