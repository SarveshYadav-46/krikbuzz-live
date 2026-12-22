import { Router } from "express";
import {
  createChatMessage,
  listChatMessages,
} from "../controllers/chatController.js";
import {
  attachOptionalAuth,
  authenticate,
  requireRole,
} from "../middleware/authMiddleware.js";

const router = Router();

router.post(
  "/matches/:id/chat",
  authenticate,
  requireRole("fan", "admin"),
  createChatMessage
);
router.get("/matches/:id/chat", attachOptionalAuth, listChatMessages);

export default router;
