import { Router } from "express";
import {
  getHealthDetails,
  getHealthStatus,
} from "../controllers/healthController.js";

const router = Router();

router.get("/health", getHealthStatus);
router.get("/health/details", getHealthDetails);

export default router;
