import api from "./api";

/**
 * Fetches current prediction window from GET /api/matches/:id/predictions/window.
 */
export const fetchPredictionWindow = async (matchId = "demo") => {
  const response = await api.get(
    `/api/matches/${encodeURIComponent(matchId)}/predictions/window`
  );
  return response.data;
};

/**
 * Fetches live leaderboard from GET /api/matches/:id/leaderboard.
 */
export const fetchLeaderboard = async (matchId = "demo") => {
  const response = await api.get(
    `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
  );
  return response.data;
};

/**
 * Fetches prediction history for the current server-assigned user.
 */
export const fetchPredictionHistory = async (matchId = "demo") => {
  const response = await api.get(
    `/api/matches/${encodeURIComponent(matchId)}/predictions/history`
  );
  return response.data;
};

/**
 * Submits a prediction via POST /api/matches/:id/predictions.
 * Exact contract: { innings, over, bucket } (no userId sent from client).
 */
export const submitMatchPrediction = async (matchId = "demo", payload) => {
  const response = await api.post(
    `/api/matches/${encodeURIComponent(matchId)}/predictions`,
    payload
  );
  return response.data;
};
