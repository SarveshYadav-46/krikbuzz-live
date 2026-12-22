import { Router } from "express";
import {
  getAdminMatchStatus,
  getMatchBalls,
  getMatchById,
  listInningsSummaries,
  listMatches,
  simulateNextDelivery,
} from "../controllers/matchController.js";
import { authenticate, requireRole } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/matches", listMatches);
router.get("/matches/:id", getMatchById);
router.get("/matches/:id/balls", getMatchBalls);
router.get("/matches/:id/innings-summaries", listInningsSummaries);

// Admin-only simulator control & status endpoints
router.post(
  "/matches/:id/simulate",
  authenticate,
  requireRole("admin"),
  simulateNextDelivery
);
router.get(
  "/matches/:id/admin/status",
  authenticate,
  requireRole("admin"),
  getAdminMatchStatus
);

export default router;
