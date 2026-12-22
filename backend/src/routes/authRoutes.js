import { Router } from "express";
import { login, me, signup } from "../controllers/authController.js";
import { authenticate } from "../middleware/authMiddleware.js";
import { authRateLimit } from "../middleware/authRateLimit.js";

const router = Router();

router.post("/signup", authRateLimit, signup);
router.post("/login", authRateLimit, login);
router.get("/me", authenticate, me);

export default router;
