import mongoose from "mongoose";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import cricketSimulator from "../services/cricketSimulator.js";
import { getInningsSummaries } from "../services/inningsSummaryService.js";
import { getAiProviderManager } from "../services/aiProviderManager.js";
import { commentaryQueue } from "../services/commentaryService.js";

const MATCH_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

function isValidMatchId(id) {
  return typeof id === "string" && MATCH_ID_PATTERN.test(id);
}

function parseSinceParam(rawValue) {
  if (rawValue === undefined || rawValue === "") {
    return { valid: true, value: 0 };
  }

  if (typeof rawValue !== "string" || !/^\d+$/.test(rawValue)) {
    return {
      valid: false,
      error: "Query parameter 'since' must be a non-negative integer.",
    };
  }

  const parsed = Number(rawValue);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return {
      valid: false,
      error: "Query parameter 'since' must be a safe non-negative integer.",
    };
  }

  return { valid: true, value: parsed };
}

function ensureDatabaseConnected(res) {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      message: "Database is unavailable. Please configure MongoDB Atlas in backend/.env.",
    });
    return false;
  }
  return true;
}

/**
 * GET /api/matches
 * Returns all matches stored in the database.
 */
export const listMatches = async (_req, res, next) => {
  try {
    if (!ensureDatabaseConnected(res)) return;

    const matches = await Match.find({})
      .sort({ updatedAt: -1 })
      .select("-__v")
      .lean();

    res.status(200).json({ matches });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/matches/:id
 * Returns full details for a single match by matchId (e.g. "demo").
 */
export const getMatchById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidMatchId(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid match ID format.",
      });
      return;
    }

    if (!ensureDatabaseConnected(res)) return;

    const match = await Match.findOne({ matchId: id }).select("-__v").lean();
    if (!match) {
      res.status(404).json({
        success: false,
        message: `Match '${id}' not found.`,
      });
      return;
    }

    res.status(200).json({ match });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/matches/:id/balls?since=0
 * Returns {"balls": [...]} containing every delivery after `since` in ascending seq order.
 */
export const getMatchBalls = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidMatchId(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid match ID format.",
      });
      return;
    }

    const sinceResult = parseSinceParam(req.query.since);
    if (!sinceResult.valid) {
      res.status(400).json({
        success: false,
        message: sinceResult.error,
      });
      return;
    }

    if (!ensureDatabaseConnected(res)) return;

    const matchExists = await Match.exists({ matchId: id });
    if (!matchExists) {
      res.status(404).json({
        success: false,
        message: `Match '${id}' not found.`,
      });
      return;
    }

    const balls = await Ball.find({
      matchId: id,
      seq: { $gt: sinceResult.value },
    })
      .sort({ seq: 1 })
      .select("-__v -_id")
      .lean();

    res.status(200).json({ balls });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/matches/:id/innings-summaries
 * Returns persisted factual/AI innings summaries newest-first.
 */
export const listInningsSummaries = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidMatchId(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid match ID format.",
      });
      return;
    }

    if (!ensureDatabaseConnected(res)) return;

    const matchExists = await Match.exists({ matchId: id });
    if (!matchExists) {
      res.status(404).json({
        success: false,
        message: `Match '${id}' not found.`,
      });
      return;
    }

    const summaries = await getInningsSummaries(id, 6);
    res.status(200).json({ matchId: id, summaries });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/matches/:id/simulate
 * Admin-only endpoint that triggers ONE delivery using the existing singleton
 * `cricketSimulator` service and its concurrency lock (`isProcessing`).
 */
export const simulateNextDelivery = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidMatchId(id)) {
      res.status(400).json({
        success: false,
        code: "INVALID_MATCH_ID",
        message: "Invalid match ID format.",
      });
      return;
    }

    if (!ensureDatabaseConnected(res)) return;

    if (id !== cricketSimulator.matchId) {
      res.status(404).json({
        success: false,
        code: "MATCH_NOT_SIMULATED",
        message: `Simulator only manages match '${cricketSimulator.matchId}'.`,
      });
      return;
    }

    if (cricketSimulator.isProcessing) {
      res.status(409).json({
        success: false,
        code: "SIMULATOR_BUSY",
        message: "Simulator is already processing a delivery. Please try again momentarily.",
      });
      return;
    }

    const result = await cricketSimulator.generateAndPersistDelivery();
    if (!result) {
      res.status(409).json({
        success: false,
        code: "SIMULATION_SKIPPED",
        message: "Delivery could not be generated (busy or duplicate guard triggered).",
      });
      return;
    }

    res.status(200).json({
      success: true,
      matchId: result.matchId,
      transition: result.transition,
      ball: result.ball,
      match: result.match,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/matches/:id/admin/status
 * Admin-only real backend status for the Admin Dashboard.
 */
export const getAdminMatchStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidMatchId(id)) {
      res.status(400).json({
        success: false,
        code: "INVALID_MATCH_ID",
        message: "Invalid match ID format.",
      });
      return;
    }

    if (!ensureDatabaseConnected(res)) return;

    const match = await Match.findOne({ matchId: id }).select("-__v").lean();
    if (!match) {
      res.status(404).json({
        success: false,
        code: "MATCH_NOT_FOUND",
        message: `Match '${id}' not found.`,
      });
      return;
    }

    const ballCount = await Ball.countDocuments({ matchId: id });
    const manager = getAiProviderManager();
    const aiQuota =
      typeof manager?.getQuotaStatus === "function" ? manager.getQuotaStatus() : null;

    res.status(200).json({
      success: true,
      match,
      ballCount,
      simulator: {
        matchId: cricketSimulator.matchId,
        running: cricketSimulator.isRunning(),
        isProcessing: Boolean(cricketSimulator.isProcessing),
        intervalMs: cricketSimulator.intervalMs,
      },
      ai: {
        quota: aiQuota,
        commentaryQueue: commentaryQueue.getStats(),
      },
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};
