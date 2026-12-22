import mongoose from "mongoose";

const inningsStatsSchema = new mongoose.Schema(
  {
    totalRuns: { type: Number, required: true, min: 0 },
    wickets: { type: Number, required: true, min: 0, max: 10 },
    legalBalls: { type: Number, required: true, min: 0 },
    overs: { type: String, required: true },
    runRate: { type: Number, required: true, min: 0 },
    fours: { type: Number, required: true, default: 0 },
    sixes: { type: Number, required: true, default: 0 },
    extrasRuns: { type: Number, required: true, default: 0 },
    wides: { type: Number, required: true, default: 0 },
    noBalls: { type: Number, required: true, default: 0 },
    topScorer: {
      name: { type: String, default: null },
      runs: { type: Number, default: 0 },
      balls: { type: Number, default: 0 },
    },
  },
  { _id: false }
);

const inningsSummarySchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    inningsId: {
      type: String,
      required: true,
      trim: true,
    },
    cycleNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    innings: {
      type: Number,
      required: true,
      enum: [1, 2],
    },
    battingTeam: {
      type: String,
      required: true,
      trim: true,
    },
    bowlingTeam: {
      type: String,
      required: true,
      trim: true,
    },
    highlights: {
      type: [String],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 3,
        message: "Innings summary must contain exactly 3 factual highlights.",
      },
    },
    summarySource: {
      type: String,
      enum: ["ai", "fallback"],
      required: true,
    },
    summaryProvider: {
      type: String,
      default: null,
      trim: true,
    },
    stats: {
      type: inningsStatsSchema,
      required: true,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { timestamps: false }
);

// Guarantees at most one summary per unique inningsId per match
inningsSummarySchema.index({ matchId: 1, inningsId: 1 }, { unique: true });

const InningsSummary = mongoose.model("InningsSummary", inningsSummarySchema);

export default InningsSummary;
