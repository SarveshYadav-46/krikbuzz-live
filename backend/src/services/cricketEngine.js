export const DEMO_MATCH_ID = "demo";
export const TEAM_A = "India";
export const TEAM_B = "Australia";
export const MAX_OVERS = 20;
export const BALLS_PER_OVER = 6;
export const MAX_LEGAL_BALLS = MAX_OVERS * BALLS_PER_OVER;
export const MAX_WICKETS = 10;

export const INDIA_PLAYERS = [
  "Rohit Sharma",
  "Shubman Gill",
  "Virat Kohli",
  "Suryakumar Yadav",
  "KL Rahul",
  "Hardik Pandya",
  "Ravindra Jadeja",
  "Axar Patel",
  "Kuldeep Yadav",
  "Jasprit Bumrah",
  "Mohammed Siraj",
];

export const AUSTRALIA_PLAYERS = [
  "Travis Head",
  "David Warner",
  "Mitchell Marsh",
  "Steve Smith",
  "Glenn Maxwell",
  "Marcus Stoinis",
  "Josh Inglis",
  "Pat Cummins",
  "Mitchell Starc",
  "Adam Zampa",
  "Josh Hazlewood",
];

/**
 * Realistic weighted outcome table (cumulative weights sum to 100).
 */
export const DELIVERY_WEIGHTS = [
  { outcome: { type: "run", runs: 0, extraType: "none" }, weight: 28 },
  { outcome: { type: "run", runs: 1, extraType: "none" }, weight: 32 },
  { outcome: { type: "run", runs: 2, extraType: "none" }, weight: 10 },
  { outcome: { type: "run", runs: 3, extraType: "none" }, weight: 2 },
  { outcome: { type: "run", runs: 4, extraType: "none" }, weight: 11 },
  { outcome: { type: "run", runs: 6, extraType: "none" }, weight: 5 },
  { outcome: { type: "wicket", runs: 0, extraType: "none" }, weight: 4 },
  { outcome: { type: "extra", runs: 1, extraType: "wide" }, weight: 5 },
  { outcome: { type: "extra", runs: 1, extraType: "no-ball" }, weight: 3 },
];

export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / BALLS_PER_OVER);
  const ballsInOver = safeBalls % BALLS_PER_OVER;
  return `${completedOvers}.${ballsInOver}`;
}

export function calculateRunRate(totalRuns, legalBalls) {
  if (!legalBalls || legalBalls <= 0) {
    return 0;
  }
  const oversDecimal = legalBalls / BALLS_PER_OVER;
  return Number((totalRuns / oversDecimal).toFixed(2));
}

export function calculateStrikeRate(runs, balls) {
  if (!balls || balls <= 0) {
    return 0;
  }
  return Number(((runs / balls) * 100).toFixed(2));
}

export function makeInningsId(cycleNumber, innings) {
  return `cycle-${cycleNumber}-inn-${innings}`;
}

export function getPlayersForTeam(teamName, matchState) {
  if (teamName === (matchState?.teamA || TEAM_A)) {
    return matchState?.teamAPlayers?.length
      ? matchState.teamAPlayers
      : INDIA_PLAYERS;
  }
  return matchState?.teamBPlayers?.length
    ? matchState.teamBPlayers
    : AUSTRALIA_PLAYERS;
}

export function pickDeliveryOutcome(rng = Math.random) {
  const totalWeight = DELIVERY_WEIGHTS.reduce((sum, item) => sum + item.weight, 0);
  const roll = rng() * totalWeight;
  let cumulative = 0;

  for (const entry of DELIVERY_WEIGHTS) {
    cumulative += entry.weight;
    if (roll < cumulative) {
      return { ...entry.outcome };
    }
  }

  return { type: "run", runs: 0, extraType: "none" };
}

function buildInitialBattingStats(players, team) {
  return players.map((name) => ({
    name,
    team,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    isOut: false,
  }));
}

export function createInitialMatchState({
  matchId = DEMO_MATCH_ID,
  cycleNumber = 1,
  lastSeq = 0,
  teamA = TEAM_A,
  teamB = TEAM_B,
  teamAPlayers = INDIA_PLAYERS,
  teamBPlayers = AUSTRALIA_PLAYERS,
} = {}) {
  return {
    matchId,
    teamA,
    teamB,
    teamAPlayers: [...teamAPlayers],
    teamBPlayers: [...teamBPlayers],
    status: "live",
    cycleNumber,
    innings: 1,
    inningsId: makeInningsId(cycleNumber, 1),
    battingTeam: teamA,
    bowlingTeam: teamB,
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    overs: "0.0",
    runRate: 0,
    striker: teamAPlayers[0],
    nonStriker: teamAPlayers[1],
    nextBatterIndex: 2,
    lastSeq,
    target: null,
    firstInningsSummary: null,
    battingStats: buildInitialBattingStats(teamAPlayers, teamA),
  };
}

function describeDelivery({ extraType, isWicket, runs, batter }) {
  if (isWicket) return `WICKET! ${batter} is out.`;
  if (extraType === "wide") return "Wide ball (+1 extra).";
  if (extraType === "no-ball") return "No-ball (+1 extra).";
  if (runs === 6) return `SIX! ${batter} launches it over the rope.`;
  if (runs === 4) return `FOUR! ${batter} finds the boundary.`;
  if (runs === 0) return `Dot ball to ${batter}.`;
  return `${runs} run${runs > 1 ? "s" : ""} by ${batter}.`;
}

/**
 * Pure state transition function for a single simulated delivery.
 * Returns the updated match state (ready for persistence) and the ball record
 * (whose scoreboard snapshot reflects the state right after this delivery).
 */
export function applyDelivery(matchState, outcome, timestamp = new Date()) {
  const battingPlayers = getPlayersForTeam(matchState.battingTeam, matchState);
  const battingStats = (matchState.battingStats || []).map((stat) => ({ ...stat }));

  const extraType = outcome.extraType || "none";
  const isWicket = outcome.type === "wicket";
  const isLegal = extraType === "none";
  const batterRuns = isLegal && !isWicket ? outcome.runs : 0;
  const totalDeliveryRuns = isWicket ? 0 : outcome.runs;

  const seq = matchState.lastSeq + 1;
  const batterName = matchState.striker;

  const preOver = Math.floor(matchState.legalBalls / BALLS_PER_OVER);
  const nextLegalBalls = matchState.legalBalls + (isLegal ? 1 : 0);
  const ballInOver = isLegal
    ? ((nextLegalBalls - 1) % BALLS_PER_OVER) + 1
    : (matchState.legalBalls % BALLS_PER_OVER);

  const nextTotalRuns = matchState.totalRuns + totalDeliveryRuns;
  const nextWickets = matchState.wickets + (isWicket ? 1 : 0);
  const nextOvers = formatOvers(nextLegalBalls);
  const nextRunRate = calculateRunRate(nextTotalRuns, nextLegalBalls);

  // Update striker batting statistics
  const batterIndex = battingStats.findIndex((s) => s.name === batterName);
  if (batterIndex !== -1) {
    const stat = battingStats[batterIndex];
    if (isLegal) {
      stat.balls += 1;
    }
    if (batterRuns > 0) {
      stat.runs += batterRuns;
      if (batterRuns === 4) stat.fours += 1;
      if (batterRuns === 6) stat.sixes += 1;
    }
    if (isWicket) {
      stat.isOut = true;
    }
    stat.strikeRate = calculateStrikeRate(stat.runs, stat.balls);
  }

  let nextStriker = matchState.striker;
  let nextNonStriker = matchState.nonStriker;
  let nextBatterIndex = matchState.nextBatterIndex;

  // Handle wicket -> bring in next batter if wickets < 10
  if (isWicket && nextWickets < MAX_WICKETS && nextBatterIndex < battingPlayers.length) {
    nextStriker = battingPlayers[nextBatterIndex];
    nextBatterIndex += 1;
  }

  // Rotate strike on odd batter runs (legal deliveries only)
  if (isLegal && !isWicket && batterRuns % 2 === 1) {
    [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
  }

  // Rotate strike at end of over (when 6th legal ball completes)
  const overCompleted = isLegal && nextLegalBalls % BALLS_PER_OVER === 0;
  if (overCompleted && nextWickets < MAX_WICKETS && nextLegalBalls < MAX_LEGAL_BALLS) {
    [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
  }

  // Snapshot strictly reflects the delivery just bowled (before any innings transition)
  const scoreboardSnapshot = {
    totalRuns: nextTotalRuns,
    wickets: nextWickets,
    legalBalls: nextLegalBalls,
    overs: nextOvers,
    runRate: nextRunRate,
    battingTeam: matchState.battingTeam,
    bowlingTeam: matchState.bowlingTeam,
    innings: matchState.innings,
    inningsId: matchState.inningsId,
    striker: nextStriker,
    nonStriker: nextNonStriker,
  };

  const ballEvent = {
    matchId: matchState.matchId,
    seq,
    cycleNumber: matchState.cycleNumber,
    innings: matchState.innings,
    inningsId: matchState.inningsId,
    over: preOver,
    ball: ballInOver,
    batter: batterName,
    runs: totalDeliveryRuns,
    batterRuns,
    extraType,
    isWicket,
    isLegal,
    description: describeDelivery({
      extraType,
      isWicket,
      runs: totalDeliveryRuns,
      batter: batterName,
    }),
    scoreboard: scoreboardSnapshot,
    timestamp,
  };

  const targetChased =
    matchState.innings === 2 &&
    matchState.target !== null &&
    nextTotalRuns >= matchState.target;
  const inningsComplete =
    nextLegalBalls >= MAX_LEGAL_BALLS || nextWickets >= MAX_WICKETS || targetChased;

  let transition = null;
  let nextMatchState = {
    ...matchState,
    status: "live",
    totalRuns: nextTotalRuns,
    wickets: nextWickets,
    legalBalls: nextLegalBalls,
    overs: nextOvers,
    runRate: nextRunRate,
    striker: nextStriker,
    nonStriker: nextNonStriker,
    nextBatterIndex,
    lastSeq: seq,
    battingStats,
  };

  if (inningsComplete && matchState.innings === 1) {
    // Switch from Innings 1 -> Innings 2
    const newBattingTeam = matchState.bowlingTeam;
    const newBowlingTeam = matchState.battingTeam;
    const newPlayers = getPlayersForTeam(newBattingTeam, matchState);

    transition = "innings_changed";
    nextMatchState = {
      ...nextMatchState,
      status: "live",
      innings: 2,
      inningsId: makeInningsId(matchState.cycleNumber, 2),
      battingTeam: newBattingTeam,
      bowlingTeam: newBowlingTeam,
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      overs: "0.0",
      runRate: 0,
      striker: newPlayers[0],
      nonStriker: newPlayers[1],
      nextBatterIndex: 2,
      lastSeq: seq,
      target: nextTotalRuns + 1,
      firstInningsSummary: {
        inningsId: matchState.inningsId,
        team: matchState.battingTeam,
        runs: nextTotalRuns,
        wickets: nextWickets,
        legalBalls: nextLegalBalls,
        overs: nextOvers,
      },
      battingStats: buildInitialBattingStats(newPlayers, newBattingTeam),
    };
  } else if (inningsComplete && matchState.innings === 2) {
    // Match cycle complete -> restart indefinitely with incremented cycleNumber & preserved lastSeq
    transition = "match_cycled";
    nextMatchState = createInitialMatchState({
      matchId: matchState.matchId,
      cycleNumber: matchState.cycleNumber + 1,
      lastSeq: seq,
      teamA: matchState.teamA,
      teamB: matchState.teamB,
      teamAPlayers: matchState.teamAPlayers,
      teamBPlayers: matchState.teamBPlayers,
    });
  }

  return { nextMatchState, ballEvent, transition };
}
