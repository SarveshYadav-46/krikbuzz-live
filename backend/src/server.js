import http from "node:http";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

import app from "./app.js";
import { connectDB, disconnectDB } from "./config/db.js";
import cricketSimulator from "./services/cricketSimulator.js";
import {
  initPredictionListeners,
  reconcilePendingPredictions,
} from "./services/predictionService.js";
import {
  initCommentaryListeners,
  reconcilePendingCommentary,
} from "./services/commentaryService.js";
import { initInningsSummaryListeners } from "./services/inningsSummaryService.js";
import {
  getAiBudgetConfig,
  getAiProviderOrder,
  getCommentaryConfig,
  getGeminiBudgetConfig,
  isAnyAiConfigured,
  isGeminiConfigured,
  isGroqConfigured,
  isSecondaryAiConfigured,
} from "./config/aiConfig.js";
import { DEMO_MATCH_ID } from "./services/cricketEngine.js";
import { attachWebSocketServer } from "./websocket/wsServer.js";

const PORT = process.env.PORT || 5000;
const SIMULATOR_ENABLED = process.env.SIMULATOR_ENABLED !== "false";

const startServer = async () => {
  const conn = await connectDB();

  // Share the single Express HTTP server on port 5000 with WebSockets (/ws)
  const server = http.createServer(app);
  const wsManager = attachWebSocketServer(server, { path: "/ws" });

  if (conn && SIMULATOR_ENABLED) {
    try {
      initPredictionListeners();
      initCommentaryListeners();
      initInningsSummaryListeners();
      if (!isAnyAiConfigured()) {
        console.warn(
          "[AI] No AI provider configured (GEMINI_API_KEY / GEMINI_MODEL or GROQ_API_KEY / GROQ_MODEL). Commentary will use deterministic fallback and AI chat moderation will fail safely with HTTP 503 until configured."
        );
      } else {
        const order = getAiProviderOrder().join(" -> ");
        const groqBudget = getAiBudgetConfig();
        const geminiBudget = getGeminiBudgetConfig();
        const commCfg = getCommentaryConfig();
        console.log(
          `[AI] Order=${order} | gemini=${isGeminiConfigured() ? "on" : "off"} (budget/day=${
            geminiBudget.dailyRequestLimit
          }), groq=${isGroqConfigured() ? "on" : "off"} (budget/day=${
            groqBudget.dailyRequestLimit
          }), customSecondary=${isSecondaryAiConfigured() ? "on" : "off"} | Commentary mode=${
            commCfg.mode
          }, batch=${commCfg.batchSize}/${commCfg.batchWindowMs}ms, minInterval=${
            commCfg.minIntervalMs
          }ms`
        );
      }
      const recoveredCount = await reconcilePendingPredictions(DEMO_MATCH_ID);
      if (recoveredCount > 0) {
        console.log(
          `[PREDICTION] Reconciled ${recoveredCount} pending prediction(s) on startup.`
        );
      }
      const recoveredCommentary = await reconcilePendingCommentary(DEMO_MATCH_ID);
      if (recoveredCommentary > 0) {
        console.log(
          `[AI] Enqueued ${recoveredCommentary} pending commentary job(s) on startup.`
        );
      }
      await cricketSimulator.start();
    } catch (error) {
      console.error(`[SIMULATOR] Failed to start: ${error.message}`);
    }
  } else if (!conn) {
    console.warn(
      "[SERVER] Simulator skipped because MongoDB is not connected. Configure Atlas MONGO_URI in backend/.env."
    );
  }

  server.listen(PORT, () => {
    console.log(
      `[SERVER] Krikbuzz Live API running in ${
        process.env.NODE_ENV || "development"
      } mode on http://localhost:${PORT}`
    );
    console.log(`[WS] WebSocket endpoint ready at ws://localhost:${PORT}/ws`);
  });

  const shutdown = async (signal) => {
    console.log(`[SERVER] ${signal} received. Shutting down gracefully...`);
    cricketSimulator.stop();
    await wsManager.close();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
};

startServer();
