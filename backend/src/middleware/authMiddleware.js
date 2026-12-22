import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import { getJwtExpiresIn, getJwtSecret } from "../config/authConfig.js";

/**
 * Signs a JWT containing strictly minimal, non-sensitive identity claims.
 * Server-side middleware still verifies user existence and current role from MongoDB.
 */
export function signAuthToken(user, { expiresIn = getJwtExpiresIn() } = {}) {
  const payload = {
    sub: String(user._id || user.id),
    role: user.role,
  };
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: "HS256",
    expiresIn,
  });
}

export function extractBearerToken(req) {
  const header = req.headers?.authorization;
  if (typeof header !== "string") return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return null;
  }
  const token = parts[1].trim();
  return token || null;
}

function buildRequestUser(userDoc) {
  const id = String(userDoc._id);
  return {
    id,
    userId: id,
    name: userDoc.name,
    userName: userDoc.name,
    email: userDoc.email,
    role: userDoc.role,
    isTestAccount: Boolean(userDoc.isTestAccount),
  };
}

async function resolveAuthenticatedUser(token) {
  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
  } catch (error) {
    if (error?.name === "TokenExpiredError") {
      return { error: { status: 401, code: "TOKEN_EXPIRED", message: "Session expired. Please sign in again." } };
    }
    return { error: { status: 401, code: "INVALID_TOKEN", message: "Invalid authentication token." } };
  }

  const userId = decoded?.sub;
  if (!userId || !mongoose.isValidObjectId(userId)) {
    return { error: { status: 401, code: "INVALID_TOKEN", message: "Invalid authentication token payload." } };
  }

  if (mongoose.connection.readyState !== 1) {
    return { error: { status: 503, code: "DB_UNAVAILABLE", message: "Database is unavailable." } };
  }

  const userDoc = await User.findById(userId)
    .select("name email role isTestAccount")
    .lean();

  if (!userDoc) {
    return { error: { status: 401, code: "USER_NOT_FOUND", message: "Authenticated account no longer exists." } };
  }

  return { user: buildRequestUser(userDoc) };
}

/**
 * Requires a valid `Authorization: Bearer <TOKEN>` JWT and attaches `req.user`.
 */
export async function authenticate(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        success: false,
        code: "AUTH_REQUIRED",
        message: "Authentication required. Please provide a Bearer token.",
      });
      return;
    }

    const result = await resolveAuthenticatedUser(token);
    if (result.error) {
      res.status(result.error.status).json({
        success: false,
        code: result.error.code,
        message: result.error.message,
      });
      return;
    }

    req.user = result.user;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Optionally attaches `req.user` when a valid Bearer token is provided.
 * Missing or invalid tokens leave `req.user = null` so public endpoints stay readable.
 */
export async function attachOptionalAuth(req, _res, next) {
  req.user = null;
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }

  try {
    const result = await resolveAuthenticatedUser(token);
    if (result.user) {
      req.user = result.user;
    }
  } catch {
    req.user = null;
  }
  next();
}

/**
 * Enforces server-side role authorization after `authenticate`.
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        code: "AUTH_REQUIRED",
        message: "Authentication required.",
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        code: "FORBIDDEN",
        message: `Access denied. Requires role: ${allowedRoles.join(" or ")}.`,
      });
      return;
    }

    next();
  };
}
