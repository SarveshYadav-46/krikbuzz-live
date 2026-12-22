import mongoose from "mongoose";
import { AskError, answerMatchQuestion } from "../services/askService.js";

const MATCH_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

/**
 * POST /api/matches/:id/ask
 * Contract request:  { "question": "Who is the top scorer?" }
 * Contract response: { "answer": "...", ... }
 */
export const askMatch = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (typeof id !== "string" || !MATCH_ID_PATTERN.test(id)) {
      res.status(400).json({
        success: false,
        code: "INVALID_MATCH_ID",
        message: "Invalid match ID format.",
      });
      return;
    }

    if (mongoose.connection.readyState !== 1) {
      res.status(503).json({
        success: false,
        code: "DB_UNAVAILABLE",
        message: "Database is unavailable.",
      });
      return;
    }

    const result = await answerMatchQuestion({
      matchId: id,
      user: req.user,
      question: req.body?.question,
    });

    res.status(200).json(result);
  } catch (error) {
    if (error instanceof AskError) {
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
};
