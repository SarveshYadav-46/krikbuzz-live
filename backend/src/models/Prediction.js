import mongoose from "mongoose";

export const PREDICTION_BUCKETS = ["0-5", "6-10", "11+"];
export const PREDICTION_STATUSES = ["pending", "scored"];

const predictionSchema = new mongoose.Schema(
  {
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
    innings: {
      type: Number,
      required: true,
      enum: [1, 2],
    },
    over: {
      type: Number,
      required: true,
      min: 0,
      max: 19,
      validate: {
        validator: Number.isInteger,
        message: "Over must be an integer (0-indexed).",
      },
    },
    bucket: {
      type: String,
      required: true,
      enum: PREDICTION_BUCKETS,
    },
    actualRuns: {
      type: Number,
      default: null,
      min: 0,
    },
    actualBucket: {
      type: String,
      enum: [...PREDICTION_BUCKETS, null],
      default: null,
    },
    points: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: PREDICTION_STATUSES,
      default: "pending",
      index: true,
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
    scoredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: false,
  }
);

// Unique compound index preventing duplicate predictions per user per over per innings
predictionSchema.index(
  { userId: 1, matchId: 1, inningsId: 1, over: 1 },
  { unique: true }
);

// Index supporting fast scoring lookups for pending predictions of a completed over
predictionSchema.index({ matchId: 1, inningsId: 1, over: 1, status: 1 });

// Index supporting leaderboard aggregation per match
predictionSchema.index({ matchId: 1, status: 1, userId: 1 });

const Prediction = mongoose.model("Prediction", predictionSchema);

export default Prediction;
