import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import User, { normalizeEmail, toPublicUser } from "../models/User.js";
import { getBcryptRounds } from "../config/authConfig.js";
import { signAuthToken } from "../middleware/authMiddleware.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

// Pre-computed dummy hash for constant-time comparison when email does not exist (prevents timing enumeration)
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("krikbuzz-dummy-timing-guard", 10);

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

/**
 * POST /api/auth/signup
 * Exact contract:
 * Request:  { "email": "...", "password": "...", "name": "..." }
 * Response: { "token": "...", "user": { "id": "...", "name": "...", "email": "...", "role": "fan" } }
 *
 * Security: ALWAYS creates a "fan" account regardless of any client-supplied role field.
 */
export const signup = async (req, res, next) => {
  try {
    if (!ensureDatabaseConnected(res)) return;

    const body = req.body || {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";

    if (name.length < 2 || name.length > 80) {
      res.status(400).json({
        success: false,
        code: "INVALID_NAME",
        message: "Name must be between 2 and 80 characters.",
      });
      return;
    }

    if (!email || email.length > 160 || !EMAIL_PATTERN.test(email)) {
      res.status(400).json({
        success: false,
        code: "INVALID_EMAIL",
        message: "Please provide a valid email address.",
      });
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      res.status(400).json({
        success: false,
        code: "INVALID_PASSWORD",
        message: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      });
      return;
    }

    const existing = await User.exists({ email });
    if (existing) {
      res.status(409).json({
        success: false,
        code: "EMAIL_EXISTS",
        message: "An account with this email already exists.",
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, getBcryptRounds());

    // Strictly whitelist fields — ignore any client-supplied role / isAdmin / isTestAccount
    const created = await User.create({
      name,
      email,
      passwordHash,
      role: "fan",
      isTestAccount: false,
    });

    const user = toPublicUser(created);
    const token = signAuthToken(created);

    res.status(201).json({ token, user });
  } catch (error) {
    if (error?.code === 11000) {
      res.status(409).json({
        success: false,
        code: "EMAIL_EXISTS",
        message: "An account with this email already exists.",
      });
      return;
    }
    if (error?.name === "ValidationError") {
      res.status(400).json({
        success: false,
        code: "VALIDATION_ERROR",
        message: Object.values(error.errors || {})[0]?.message || "Invalid user data.",
      });
      return;
    }
    next(error);
  }
};

/**
 * POST /api/auth/login
 * Exact contract:
 * Request:  { "email": "...", "password": "..." }
 * Response: { "token": "...", "user": { "id": "...", "name": "...", "email": "...", "role": "..." } }
 *
 * Security: Uses a single generic error message for invalid email OR password
 * to prevent user enumeration.
 */
export const login = async (req, res, next) => {
  try {
    if (!ensureDatabaseConnected(res)) return;

    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      res.status(400).json({
        success: false,
        code: "MISSING_CREDENTIALS",
        message: "Email and password are required.",
      });
      return;
    }

    const userDoc = await User.findOne({ email }).select("+passwordHash");
    const hashToCompare = userDoc?.passwordHash || DUMMY_PASSWORD_HASH;
    const isMatch = await bcrypt.compare(password, hashToCompare);

    if (!userDoc || !isMatch) {
      res.status(401).json({
        success: false,
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      });
      return;
    }

    const user = toPublicUser(userDoc);
    const token = signAuthToken(userDoc);

    res.status(200).json({ token, user });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/auth/me
 * Protected endpoint returning the currently authenticated user's profile.
 */
export const me = async (req, res) => {
  res.status(200).json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
    },
  });
};
