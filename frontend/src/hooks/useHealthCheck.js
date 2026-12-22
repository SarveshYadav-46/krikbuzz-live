import { useCallback, useEffect, useState } from "react";
import { fetchHealthDetails } from "../services/healthService";

export const useHealthCheck = () => {
  const [state, setState] = useState({
    status: "loading", // "loading" | "success" | "error"
    data: null,
    error: null,
  });

  const checkHealth = useCallback(async () => {
    setState({ status: "loading", data: null, error: null });

    try {
      const data = await fetchHealthDetails();
      setState({ status: "success", data, error: null });
    } catch (err) {
      const message =
        err.response?.data?.message ||
        err.message ||
        "Unable to reach the backend server.";
      setState({ status: "error", data: null, error: message });
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return {
    status: state.status,
    data: state.data,
    error: state.error,
    retry: checkHealth,
  };
};
