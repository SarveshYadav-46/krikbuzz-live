import { monitorEventLoopDelay } from "node:perf_hooks";
import { getDBName, getDBStatus, isAtlasURI } from "../config/db.js";
import { getAiProviderManager } from "../services/aiProviderManager.js";
import { commentaryQueue } from "../services/commentaryService.js";
import cricketSimulator from "../services/cricketSimulator.js";
import { getActiveWsBroadcastStats } from "../websocket/wsServer.js";

const eventLoopHistogram = monitorEventLoopDelay({ resolution: 20 });
eventLoopHistogram.enable();

function getRuntimePerfSnapshot() {
  const mem = process.memoryUsage();
  return {
    eventLoopDelayMs: {
      mean: Number((eventLoopHistogram.mean / 1e6).toFixed(2)),
      p95: Number((eventLoopHistogram.percentile(95) / 1e6).toFixed(2)),
      p99: Number((eventLoopHistogram.percentile(99) / 1e6).toFixed(2)),
      max: Number((eventLoopHistogram.max / 1e6).toFixed(2)),
    },
    memoryMb: {
      rss: Number((mem.rss / 1048576).toFixed(1)),
      heapUsed: Number((mem.heapUsed / 1048576).toFixed(1)),
      heapTotal: Number((mem.heapTotal / 1048576).toFixed(1)),
    },
    simulator: cricketSimulator.getTimingStats(),
    websocket: getActiveWsBroadcastStats(),
  };
}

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
    performance: getRuntimePerfSnapshot(),
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};
