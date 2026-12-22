import mongoose from "mongoose";
import Match from "../models/Match.js";
import {
  PredictionError,
  getLeaderboard,
  getPredictionHistory,
  getPredictionWindow,
  submitPrediction,
} from "../services/predictionService.js";

const MATCH_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

function isValidMatchId(id) {
  return typeof id === "string" && MATCH_ID_PATTERN.test(id);
}

function ensureDatabaseConnected(res) {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      code: "DB_UNAVAILABLE",
      message: "Database is unavailable.",
    });
    return false;
  }
  return true;
}

function handleControllerError(error, res, next) {
  if (error instanceof PredictionError) {
    res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message,
    });
    return;
  }
  next(error);
}

/**
 * POST /api/matches/:id/predictions
 * Contract body: { "innings": 1, "over": 5, "bucket": "6-10" }
 * User identity is derived strictly server-side by identityMiddleware.
 */
export const createPrediction = async (req, res, next) => {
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

    const { innings, over, bucket, inningsId, cycleNumber } = req.body || {};

    const result = await submitPrediction({
      matchId: id,
      user: req.user,
      innings,
      over,
      bucket,
      inningsId,
      cycleNumber,
    });

    res.status(201).json({
      success: true,
      prediction: result.prediction,
      window: result.window,
    });
  } catch (error) {
    handleControllerError(error, res, next);
  }
};

/**
 * GET /api/matches/:id/leaderboard
 */
export const listLeaderboard = async (req, res, next) => {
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

    const matchExists = await Match.exists({ matchId: id });
    if (!matchExists) {
      res.status(404).json({
        success: false,
        code: "MATCH_NOT_FOUND",
        message: `Match '${id}' not found.`,
      });
      return;
    }

    const payload = await getLeaderboard(id);
    res.status(200).json(payload);
  } catch (error) {
    handleControllerError(error, res, next);
  }
};

/**
 * GET /api/matches/:id/predictions/window
 */
export const fetchPredictionWindow = async (req, res, next) => {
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

    const window = await getPredictionWindow(id, req.user?.userId || null);
    res.status(200).json({
      ...window,
      currentUser: req.user || null,
    });
  } catch (error) {
    handleControllerError(error, res, next);
  }
};

/**
 * GET /api/matches/:id/predictions/history
 */
export const fetchPredictionHistory = async (req, res, next) => {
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

    const matchExists = await Match.exists({ matchId: id });
    if (!matchExists) {
      res.status(404).json({
        success: false,
        code: "MATCH_NOT_FOUND",
        message: `Match '${id}' not found.`,
      });
      return;
    }

    const predictions = await getPredictionHistory(id, req.user.userId);
    res.status(200).json({
      matchId: id,
      user: req.user,
      predictions,
    });
  } catch (error) {
    handleControllerError(error, res, next);
  }
};
