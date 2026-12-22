/**
 * Identity middleware (Part 8).
 *
 * Temporary development identities (`x-dev-session`) have been completely removed.
 * All protected routes now require a verified JWT Bearer token resolved strictly
 * against MongoDB via `authMiddleware.js`.
 */
import {
  attachOptionalAuth,
  authenticate,
  requireRole,
} from "./authMiddleware.js";

export function isTemporaryIdentityEnabled() {
  return false;
}

export const requireIdentity = authenticate;
export const attachOptionalIdentity = attachOptionalAuth;
export { requireRole };
