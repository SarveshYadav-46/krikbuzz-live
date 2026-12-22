import { SlidingWindowRateLimiter } from "../services/rateLimitService.js";

/**
 * IP-based rate limiter for authentication endpoints (signup/login)
 * to mitigate brute-force and credential-stuffing attacks.
 */
const DEFAULT_AUTH_MAX_ATTEMPTS = 15;
const DEFAULT_AUTH_WINDOW_MS = 60_000;

export const authRateLimiter = new SlidingWindowRateLimiter({
  maxMessages: DEFAULT_AUTH_MAX_ATTEMPTS,
  windowMs: DEFAULT_AUTH_WINDOW_MS,
});

export function createAuthRateLimitMiddleware(limiter = authRateLimiter) {
  return (req, res, next) => {
    const key = `auth:${req.ip || req.socket?.remoteAddress || "unknown"}`;
    const slot = limiter.reserveSlot(key);
    if (!slot.allowed) {
      res.set("Retry-After", String(slot.retryAfterSeconds));
      res.status(429).json({
        success: false,
        code: "AUTH_RATE_LIMITED",
        message: `Too many authentication attempts. Please try again in ${slot.retryAfterSeconds}s.`,
        retryAfterSeconds: slot.retryAfterSeconds,
      });
      return;
    }
    slot.commit();
    next();
  };
}

export const authRateLimit = createAuthRateLimitMiddleware(authRateLimiter);
