import mongoose from "mongoose";

const battingStatSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    team: { type: String, required: true, trim: true },
    runs: { type: Number, required: true, default: 0, min: 0 },
    balls: { type: Number, required: true, default: 0, min: 0 },
    fours: { type: Number, required: true, default: 0, min: 0 },
    sixes: { type: Number, required: true, default: 0, min: 0 },
    strikeRate: { type: Number, required: true, default: 0, min: 0 },
    isOut: { type: Boolean, required: true, default: false },
  },
  { _id: false }
);

const bowlingStatSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    team: { type: String, required: true, trim: true },
    legalBalls: { type: Number, required: true, default: 0, min: 0, max: 24 },
    overs: { type: String, required: true, default: "0.0" },
    maidens: { type: Number, required: true, default: 0, min: 0 },
    runsConceded: { type: Number, required: true, default: 0, min: 0 },
    wickets: { type: Number, required: true, default: 0, min: 0 },
    economy: { type: Number, required: true, default: 0, min: 0 },
    wides: { type: Number, required: true, default: 0, min: 0 },
    noBalls: { type: Number, required: true, default: 0, min: 0 },
    dots: { type: Number, required: true, default: 0, min: 0 },
  },
  { _id: false }
);

const inningsSummarySchema = new mongoose.Schema(
  {
    inningsId: { type: String, default: null },
    team: { type: String, default: null },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    overs: { type: String, default: "0.0" },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      default: "demo",
      trim: true,
      index: true,
    },
    teamA: {
      type: String,
      required: true,
      default: "India",
      trim: true,
    },
    teamB: {
      type: String,
      required: true,
      default: "Australia",
      trim: true,
    },
    teamAPlayers: {
      type: [String],
      required: true,
      default: [],
    },
    teamBPlayers: {
      type: [String],
      required: true,
      default: [],
    },
    status: {
      type: String,
      enum: ["live", "innings_break", "completed"],
      default: "live",
    },
    cycleNumber: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    innings: {
      type: Number,
      required: true,
      enum: [1, 2],
      default: 1,
    },
    inningsId: {
      type: String,
      required: true,
      default: "cycle-1-inn-1",
      trim: true,
    },
    battingTeam: {
      type: String,
      required: true,
      default: "India",
      trim: true,
    },
    bowlingTeam: {
      type: String,
      required: true,
      default: "Australia",
      trim: true,
    },
    totalRuns: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    wickets: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 10,
    },
    legalBalls: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    overs: {
      type: String,
      required: true,
      default: "0.0",
    },
    runRate: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    striker: {
      type: String,
      required: true,
      trim: true,
    },
    nonStriker: {
      type: String,
      required: true,
      trim: true,
    },
    currentBowler: {
      type: String,
      default: null,
      trim: true,
    },
    currentOverRuns: {
      type: Number,
      default: 0,
      min: 0,
    },
    currentOverLegalBalls: {
      type: Number,
      default: 0,
      min: 0,
      max: 6,
    },
    nextBatterIndex: {
      type: Number,
      required: true,
      default: 2,
      min: 2,
    },
    lastSeq: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    predictionRevision: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    target: {
      type: Number,
      default: null,
    },
    firstInningsSummary: {
      type: inningsSummarySchema,
      default: null,
    },
    firstInningsBattingStats: {
      type: [battingStatSchema],
      default: [],
    },
    firstInningsBowlingStats: {
      type: [bowlingStatSchema],
      default: [],
    },
    battingStats: {
      type: [battingStatSchema],
      default: [],
    },
    bowlingStats: {
      type: [bowlingStatSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

const Match = mongoose.model("Match", matchSchema);

export default Match;
