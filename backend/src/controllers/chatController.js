import mongoose from "mongoose";
import {
  ChatError,
  DEFAULT_CHAT_LIMIT,
  MAX_CHAT_LIMIT,
  getChatHistory,
  sendChatMessage,
} from "../services/chatService.js";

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

function parseLimit(rawLimit) {
  if (rawLimit === undefined || rawLimit === "") {
    return { valid: true, value: DEFAULT_CHAT_LIMIT };
  }
  if (typeof rawLimit !== "string" || !/^\d+$/.test(rawLimit)) {
    return {
      valid: false,
      error: `Query parameter 'limit' must be an integer between 1 and ${MAX_CHAT_LIMIT}.`,
    };
  }
  const parsed = Number(rawLimit);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_CHAT_LIMIT) {
    return {
      valid: false,
      error: `Query parameter 'limit' must be between 1 and ${MAX_CHAT_LIMIT}.`,
    };
  }
  return { valid: true, value: parsed };
}

function parseBefore(rawBefore) {
  if (rawBefore === undefined || rawBefore === "") {
    return { valid: true, value: null };
  }
  if (typeof rawBefore !== "string") {
    return { valid: false, error: "Query parameter 'before' must be an ISO date string." };
  }
  const date = new Date(rawBefore);
  if (Number.isNaN(date.getTime())) {
    return { valid: false, error: "Query parameter 'before' must be a valid ISO date string." };
  }
  return { valid: true, value: date };
}

function handleChatError(error, res, next) {
  if (error instanceof ChatError) {
    if (error.statusCode === 429 && error.details?.retryAfterSeconds) {
      res.set("Retry-After", String(error.details.retryAfterSeconds));
    }
    res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message,
      ...error.details,
    });
    return;
  }
  next(error);
}

/**
 * POST /api/matches/:id/chat
 * Exact contract body: { "text": "Great boundary!" }
 * User identity is strictly resolved server-side by identityMiddleware.
 */
export const createChatMessage = async (req, res, next) => {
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

    const { text } = req.body || {};
    const result = await sendChatMessage({
      matchId: id,
      user: req.user,
      text,
    });

    res.status(201).json({
      success: true,
      message: result.message,
      rateLimit: result.rateLimit,
    });
  } catch (error) {
    handleChatError(error, res, next);
  }
};

/**
 * GET /api/matches/:id/chat?limit=50&before=<ISO>
 * Returns paginated, accepted-only messages in chronological order.
 */
export const listChatMessages = async (req, res, next) => {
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

    const limitResult = parseLimit(req.query.limit);
    if (!limitResult.valid) {
      res.status(400).json({
        success: false,
        code: "INVALID_LIMIT",
        message: limitResult.error,
      });
      return;
    }

    const beforeResult = parseBefore(req.query.before);
    if (!beforeResult.valid) {
      res.status(400).json({
        success: false,
        code: "INVALID_BEFORE",
        message: beforeResult.error,
      });
      return;
    }

    if (!ensureDatabaseConnected(res)) return;

    const payload = await getChatHistory({
      matchId: id,
      limit: limitResult.value,
      before: beforeResult.value,
    });

    res.status(200).json({
      ...payload,
      currentUser: req.user || null,
    });
  } catch (error) {
    handleChatError(error, res, next);
  }
};
