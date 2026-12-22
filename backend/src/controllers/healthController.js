import { getDBName, getDBStatus, isAtlasURI } from "../config/db.js";
import { getAiProviderManager } from "../services/aiProviderManager.js";
import { commentaryQueue } from "../services/commentaryService.js";

/**
 * GET /api/health
 * Lightweight liveness check — returns exact contract {"status":"ok"}.
 */
export const getHealthStatus = (_req, res) => {
  res.status(200).json({ status: "ok" });
};

/**
 * GET /api/health/details
 * Detailed diagnostics including database connection state, AI provider health/quota, uptime, and env.
 */
export const getHealthDetails = (_req, res) => {
  const manager = getAiProviderManager();
  const aiQuota =
    typeof manager?.getQuotaStatus === "function" ? manager.getQuotaStatus() : null;

  res.status(200).json({
    success: true,
    service: "Krikbuzz Live API",
    status: "ok",
    environment: process.env.NODE_ENV || "development",
    database: getDBStatus(),
    databaseName: getDBName(),
    connectionType: isAtlasURI() ? "atlas" : "standard",
    ai: {
      quota: aiQuota,
      commentaryQueue: commentaryQueue.getStats(),
    },
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};
