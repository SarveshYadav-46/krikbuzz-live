import mongoose from "mongoose";

export const MODERATION_STATUSES = ["accepted", "rejected"];
export const MAX_CHAT_TEXT_LENGTH = 300;

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    userId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: MAX_CHAT_TEXT_LENGTH,
    },
    moderationStatus: {
      type: String,
      required: true,
      enum: MODERATION_STATUSES,
      default: "accepted",
      index: true,
    },
    moderationReason: {
      type: String,
      default: null,
      trim: true,
    },
    isTestRecord: {
      type: Boolean,
      default: false,
      index: true,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

// Supports fast paginated public chat history per match (accepted only, newest/oldest)
chatMessageSchema.index({ matchId: 1, moderationStatus: 1, createdAt: -1, _id: -1 });

// Supports user-specific rate-limit audit queries per match and time window
chatMessageSchema.index({ userId: 1, matchId: 1, moderationStatus: 1, createdAt: -1 });

const ChatMessage = mongoose.model("ChatMessage", chatMessageSchema);

export default ChatMessage;
