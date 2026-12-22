import { Router } from "express";
import {
  createPrediction,
  fetchPredictionHistory,
  fetchPredictionWindow,
  listLeaderboard,
} from "../controllers/predictionController.js";
import {
  attachOptionalAuth,
  authenticate,
  requireRole,
} from "../middleware/authMiddleware.js";

const router = Router();

router.post(
  "/matches/:id/predictions",
  authenticate,
  requireRole("fan"),
  createPrediction
);
router.get("/matches/:id/leaderboard", listLeaderboard);
router.get(
  "/matches/:id/predictions/window",
  attachOptionalAuth,
  fetchPredictionWindow
);
router.get(
  "/matches/:id/predictions/history",
  authenticate,
  fetchPredictionHistory
);

export default router;
