import api from "./api";

/**
 * Calls GET /api/health (returns exact {"status":"ok"}).
 */
export const fetchHealthStatus = async () => {
  const response = await api.get("/api/health");
  return response.data;
};

/**
 * Calls GET /api/health/details for diagnostic metadata.
 */
export const fetchHealthDetails = async () => {
  const response = await api.get("/api/health/details");
  return response.data;
};
