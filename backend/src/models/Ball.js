import mongoose from "mongoose";

const scoreboardSnapshotSchema = new mongoose.Schema(
  {
    totalRuns: { type: Number, required: true, min: 0 },
    wickets: { type: Number, required: true, min: 0, max: 10 },
    legalBalls: { type: Number, required: true, min: 0 },
    overs: { type: String, required: true },
    runRate: { type: Number, required: true, min: 0 },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    innings: { type: Number, required: true, enum: [1, 2] },
    inningsId: { type: String, required: true },
    striker: { type: String, required: true },
    nonStriker: { type: String, required: true },
    currentBowler: { type: String, default: null, trim: true },
  },
  { _id: false }
);

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    seq: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Sequence number must be an integer.",
      },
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
    inningsId: {
      type: String,
      required: true,
      trim: true,
    },
    over: {
      type: Number,
      required: true,
      min: 0,
    },
    ball: {
      type: Number,
      required: true,
      min: 0,
      max: 6,
    },
    batter: {
      type: String,
      required: true,
      trim: true,
    },
    bowler: {
      type: String,
      default: null,
      trim: true,
    },
    wicketType: {
      type: String,
      default: null,
      trim: true,
    },
    runs: {
      type: Number,
      required: true,
      min: 0,
    },
    batterRuns: {
      type: Number,
      required: true,
      min: 0,
    },
    extraType: {
      type: String,
      enum: ["none", "wide", "no-ball"],
      default: "none",
    },
    isWicket: {
      type: Boolean,
      required: true,
      default: false,
    },
    isLegal: {
      type: Boolean,
      required: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    commentary: {
      type: String,
      default: null,
      trim: true,
    },
    commentarySource: {
      type: String,
      enum: ["ai", "reused", "fallback", null],
      default: null,
    },
    commentaryProvider: {
      type: String,
      default: null,
      trim: true,
    },
    commentaryStatus: {
      type: String,
      enum: ["pending", "completed", "failed"],
      default: "pending",
    },
    commentaryUpdatedAt: {
      type: Date,
      default: null,
    },
    scoreboard: {
      type: scoreboardSnapshotSchema,
      required: true,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

// Unique compound index ensuring strictly unique sequence numbers per match
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

// Compound index supporting replay queries by match, innings, and sequence order
ballSchema.index({ matchId: 1, inningsId: 1, seq: 1 });

// Supports restart recovery of pending AI commentary
ballSchema.index({ matchId: 1, commentaryStatus: 1, seq: 1 });

const Ball = mongoose.model("Ball", ballSchema);

export default Ball;
