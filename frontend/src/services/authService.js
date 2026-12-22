import api from "./api";

export const signupRequest = async ({ name, email, password }) => {
  const response = await api.post("/api/auth/signup", { name, email, password });
  return response.data;
};

export const loginRequest = async ({ email, password }) => {
  const response = await api.post("/api/auth/login", { email, password });
  return response.data;
};

export const fetchMeRequest = async () => {
  const response = await api.get("/api/auth/me");
  return response.data;
};

export const fetchAdminStatusRequest = async (matchId = "demo") => {
  const response = await api.get(
    `/api/matches/${encodeURIComponent(matchId)}/admin/status`
  );
  return response.data;
};

export const triggerSimulationRequest = async (matchId = "demo") => {
  const response = await api.post(
    `/api/matches/${encodeURIComponent(matchId)}/simulate`
  );
  return response.data;
};
