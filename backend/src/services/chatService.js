import Match from "../models/Match.js";
import ChatMessage, { MAX_CHAT_TEXT_LENGTH } from "../models/ChatMessage.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import {
  ModerationUnavailableError,
  moderateMessage,
} from "./moderationService.js";
import chatRateLimiter, {
  SlidingWindowRateLimiter,
} from "./rateLimitService.js";

export const DEFAULT_CHAT_LIMIT = 50;
export const MAX_CHAT_LIMIT = 100;

/**
 * Separate attempt-based rate limiter (12 attempts per user per 30s).
 * Prevents AI API abuse through repeatedly rejected/moderated messages,
 * while preserving the 5 accepted messages per 10s limit.
 */
export const chatAttemptRateLimiter = new SlidingWindowRateLimiter({
  maxMessages: 12,
  windowMs: 30_000,
});

export class ChatError extends Error {
  constructor(statusCode, code, message, details = {}) {
    super(message);
    this.name = "ChatError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function formatPublicChatMessage(doc) {
  return {
    type: "chat",
    messageId: String(doc._id),
    matchId: doc.matchId,
    userId: doc.userId,
    userName: doc.userName,
    text: doc.text,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : new Date(doc.createdAt).toISOString(),
  };
}

/**
 * Validates, attempt-throttles, rate-limits, moderates (rule-based + Groq AI),
 * persists, and broadcasts a fan chat message.
 * Broadcasts strictly after successful moderation and MongoDB insertion.
 * Fails safely with HTTP 503 if AI moderation is unavailable.
 */
export async function sendChatMessage({
  matchId,
  user,
  text,
  rateLimiter = chatRateLimiter,
  attemptLimiter = chatAttemptRateLimiter,
}) {
  if (!user?.userId || !user?.userName) {
    throw new ChatError(401, "AUTH_REQUIRED", "Valid user identity is required.");
  }

  if (typeof text !== "string") {
    throw new ChatError(400, "INVALID_MESSAGE", "Field 'text' must be a string.");
  }

  const trimmed = text.trim();
  if (trimmed.length === 0) {
    throw new ChatError(400, "EMPTY_MESSAGE", "Chat message cannot be empty.");
  }

  if (trimmed.length > MAX_CHAT_TEXT_LENGTH) {
    throw new ChatError(
      400,
      "MESSAGE_TOO_LONG",
      `Chat message cannot exceed ${MAX_CHAT_TEXT_LENGTH} characters.`
    );
  }

  const matchExists = await Match.exists({ matchId });
  if (!matchExists) {
    throw new ChatError(404, "MATCH_NOT_FOUND", `Match '${matchId}' not found.`);
  }

  // Separate attempt-based throttle (always commits on valid attempt to protect AI API)
  const attemptSlot = attemptLimiter.reserveSlot(user.userId);
  if (!attemptSlot.allowed) {
    throw new ChatError(
      429,
      "ATTEMPT_RATE_LIMITED",
      `Too many chat attempts. Please wait ${attemptSlot.retryAfterSeconds}s before trying again.`,
      {
        retryAfterMs: attemptSlot.retryAfterMs,
        retryAfterSeconds: attemptSlot.retryAfterSeconds,
      }
    );
  }

  // Accepted-message rate limit (5 accepted messages per 10 seconds)
  const reservation = rateLimiter.reserveSlot(user.userId);
  if (!reservation.allowed) {
    attemptSlot.release();
    throw new ChatError(
      429,
      "RATE_LIMITED",
      `Rate limit exceeded. You can send up to 5 messages every 10 seconds. Try again in ${reservation.retryAfterSeconds}s.`,
      {
        retryAfterMs: reservation.retryAfterMs,
        retryAfterSeconds: reservation.retryAfterSeconds,
      }
    );
  }

  try {
    let moderation;
    try {
      moderation = await moderateMessage(trimmed);
    } catch (modError) {
      // Fail closed: never publish unmoderated messages when AI moderation is down
      reservation.release();
      attemptSlot.commit(Date.now());
      if (modError instanceof ModerationUnavailableError) {
        throw new ChatError(
          503,
          "MODERATION_UNAVAILABLE",
          modError.message
        );
      }
      throw new ChatError(
        503,
        "MODERATION_UNAVAILABLE",
        "Chat moderation service is temporarily unavailable."
      );
    }

    if (!moderation.allowed) {
      // Rejected messages do NOT consume the accepted 5/10s quota,
      // but DO consume the attempt-based quota to prevent AI API abuse.
      reservation.release();
      attemptSlot.commit(Date.now());

      // Best-effort audit persistence (public GET strictly filters accepted only)
      try {
        await ChatMessage.create({
          matchId,
          userId: user.userId,
          userName: user.userName,
          text: trimmed,
          moderationStatus: "rejected",
          moderationReason: moderation.reason || "Message violates community guidelines.",
          createdAt: new Date(),
        });
      } catch {
        // Never mask the 422 moderation rejection if audit write fails
      }

      throw new ChatError(
        422,
        "MODERATION_REJECTED",
        moderation.reason || "Message was rejected by chat moderation.",
        {
          reason: moderation.reason || "Inappropriate content.",
          provider: moderation.provider,
        }
      );
    }

    const createdAt = new Date();
    const saved = await ChatMessage.create({
      matchId,
      userId: user.userId,
      userName: user.userName,
      text: trimmed,
      moderationStatus: "accepted",
      moderationReason: null,
      isTestRecord: Boolean(user.isTestAccount),
      createdAt,
    });

    // Commit both slots ONLY after successful moderation & DB insertion
    reservation.commit(createdAt.getTime());
    attemptSlot.commit(createdAt.getTime());

    const publicMessage = formatPublicChatMessage(saved);

    // Broadcast strictly after successful DB insertion
    eventBus.emit(EVENTS.CHAT_MESSAGE, publicMessage);

    return {
      message: publicMessage,
      rateLimit: {
        remaining: reservation.remaining,
        windowMs: rateLimiter.windowMs,
        maxMessages: rateLimiter.maxMessages,
      },
    };
  } catch (error) {
    reservation.release();
    attemptSlot.release();
    throw error;
  }
}

/**
 * Retrieves paginated, accepted-only chat messages in chronological order (oldest -> newest).
 */
export async function getChatHistory({
  matchId,
  limit = DEFAULT_CHAT_LIMIT,
  before = null,
}) {
  const matchExists = await Match.exists({ matchId });
  if (!matchExists) {
    throw new ChatError(404, "MATCH_NOT_FOUND", `Match '${matchId}' not found.`);
  }

  const query = {
    matchId,
    moderationStatus: "accepted",
    isTestRecord: { $ne: true },
    userId: { $not: /^dev-user-/ },
  };

  if (before) {
    query.createdAt = { $lt: before };
  }

  // Fetch limit + 1 newest-first to determine whether older pages exist
  const docs = await ChatMessage.find(query)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .select("-__v")
    .lean();

  const hasMore = docs.length > limit;
  const pageDocs = hasMore ? docs.slice(0, limit) : docs;

  // Return chronologically (oldest -> newest) for chat display
  const ordered = pageDocs.reverse();
  const messages = ordered.map(formatPublicChatMessage);
  const nextBefore = hasMore && messages.length > 0 ? messages[0].createdAt : null;

  return {
    matchId,
    messages,
    pagination: {
      limit,
      hasMore,
      nextBefore,
    },
  };
}
