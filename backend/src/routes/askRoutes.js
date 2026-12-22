import { Router } from "express";
import { askMatch } from "../controllers/askController.js";
import { attachOptionalIdentity } from "../middleware/identityMiddleware.js";

const router = Router();

router.post("/matches/:id/ask", attachOptionalIdentity, askMatch);

export default router;
