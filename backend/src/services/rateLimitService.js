/**
 * Isolated sliding-window rate limiter for chat messages.
 *
 * Rule: 5 accepted messages per user per 10 seconds.
 * - Uses atomic synchronous slot reservation (`reserveSlot`) so simultaneous
 *   concurrent HTTP requests from the same user cannot bypass the limit.
 * - Rejected (422/400/DB-error) requests call `release()`, so only accepted
 *   messages count toward the user's quota.
 * - Encapsulated behind a clean class interface so Redis (e.g. ZSET) can
 *   replace this in-memory store later without modifying `chatService.js`.
 */

export const DEFAULT_MAX_MESSAGES = 5;
export const DEFAULT_WINDOW_MS = 10_000;

export class SlidingWindowRateLimiter {
  constructor({
    maxMessages = DEFAULT_MAX_MESSAGES,
    windowMs = DEFAULT_WINDOW_MS,
  } = {}) {
    this.maxMessages = maxMessages;
    this.windowMs = windowMs;
    /** @type {Map<string, { timestamps: number[], inFlight: number }>} */
    this.buckets = new Map();
  }

  _prune(bucket, now) {
    const cutoff = now - this.windowMs;
    let firstValid = 0;
    while (firstValid < bucket.timestamps.length && bucket.timestamps[firstValid] <= cutoff) {
      firstValid += 1;
    }
    if (firstValid > 0) {
      bucket.timestamps.splice(0, firstValid);
    }
  }

  /**
   * Synchronously reserves a rate-limit slot for `userId`.
   * Because Node.js executes this without any `await`, concurrent requests
   * cannot race past `maxMessages`.
   */
  reserveSlot(userId, now = Date.now()) {
    let bucket = this.buckets.get(userId);
    if (!bucket) {
      bucket = { timestamps: [], inFlight: 0 };
      this.buckets.set(userId, bucket);
    }

    this._prune(bucket, now);

    const activeCount = bucket.timestamps.length + bucket.inFlight;
    if (activeCount >= this.maxMessages) {
      const oldest = bucket.timestamps[0];
      const retryAfterMs = oldest
        ? Math.max(1, this.windowMs - (now - oldest))
        : this.windowMs;
      return {
        allowed: false,
        retryAfterMs,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }

    bucket.inFlight += 1;
    let finalized = false;

    return {
      allowed: true,
      retryAfterMs: 0,
      retryAfterSeconds: 0,
      remaining: Math.max(0, this.maxMessages - (activeCount + 1)),
      commit: (acceptedAt = Date.now()) => {
        if (finalized) return;
        finalized = true;
        bucket.inFlight = Math.max(0, bucket.inFlight - 1);
        bucket.timestamps.push(acceptedAt);
      },
      release: () => {
        if (finalized) return;
        finalized = true;
        bucket.inFlight = Math.max(0, bucket.inFlight - 1);
        if (bucket.timestamps.length === 0 && bucket.inFlight === 0) {
          this.buckets.delete(userId);
        }
      },
    };
  }

  reset() {
    this.buckets.clear();
  }
}

const chatRateLimiter = new SlidingWindowRateLimiter({
  maxMessages: DEFAULT_MAX_MESSAGES,
  windowMs: DEFAULT_WINDOW_MS,
});

export default chatRateLimiter;
