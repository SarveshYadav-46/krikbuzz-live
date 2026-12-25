export const DEMO_MATCH_ID = "demo";
export const TEAM_A = "India";
export const TEAM_B = "Australia";
export const MAX_OVERS = 20;
export const BALLS_PER_OVER = 6;
export const MAX_OVERS_PER_BOWLER = 4;
export const MAX_LEGAL_BALLS_PER_BOWLER = MAX_OVERS_PER_BOWLER * BALLS_PER_OVER;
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

export const INDIA_BOWLERS = [
  "Jasprit Bumrah",
  "Mohammed Siraj",
  "Hardik Pandya",
  "Axar Patel",
  "Kuldeep Yadav",
];

export const AUSTRALIA_BOWLERS = [
  "Mitchell Starc",
  "Pat Cummins",
  "Josh Hazlewood",
  "Adam Zampa",
  "Glenn Maxwell",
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

export function calculateEconomy(runsConceded, legalBalls) {
  if (!legalBalls || legalBalls <= 0) {
    return 0;
  }
  return Number((runsConceded / (legalBalls / BALLS_PER_OVER)).toFixed(2));
}

export function getBowlersForTeam(teamName, matchState) {
  const teamAName = matchState?.teamA || TEAM_A;
  const teamBName = matchState?.teamB || TEAM_B;
  const players = getPlayersForTeam(teamName, matchState);

  if (teamName === teamAName && teamAName === TEAM_A) {
    return INDIA_BOWLERS.filter((p) => players.includes(p));
  }
  if (teamName === teamBName && teamBName === TEAM_B) {
    return AUSTRALIA_BOWLERS.filter((p) => players.includes(p));
  }
  // Custom team fallback: use up to 5 tail/all-round players (enough for 20 overs at 4 ov max)
  return players.slice(-Math.min(5, players.length)).reverse();
}

function createEmptyBowlerStat(name, team) {
  return {
    name,
    team,
    legalBalls: 0,
    overs: "0.0",
    maidens: 0,
    runsConceded: 0,
    wickets: 0,
    economy: 0,
    wides: 0,
    noBalls: 0,
    dots: 0,
  };
}

function ensureBowlerStat(bowlingStats, bowlerName, team) {
  let idx = bowlingStats.findIndex((b) => b.name === bowlerName);
  if (idx === -1) {
    bowlingStats.push(createEmptyBowlerStat(bowlerName, team));
    idx = bowlingStats.length - 1;
  }
  return bowlingStats[idx];
}

/**
 * Selects the next eligible bowler respecting T20 rules:
 * - Cannot exceed 4 overs (24 legal balls) per innings
 * - Cannot bowl consecutive overs (when another eligible bowler is available)
 * - Balances workload deterministically across the attack (fewest legal balls, then attack order)
 */
export function pickNextBowler(
  bowlingStats = [],
  previousBowler = null,
  bowlingTeam = TEAM_B,
  matchState = null
) {
  const pool = getBowlersForTeam(bowlingTeam, matchState);
  if (pool.length === 0) return previousBowler || null;

  const ballsByName = new Map();
  for (const s of bowlingStats) {
    ballsByName.set(s.name, Number(s.legalBalls) || 0);
  }

  const underCap = pool.filter(
    (name) => (ballsByName.get(name) || 0) < MAX_LEGAL_BALLS_PER_BOWLER
  );
  if (underCap.length === 0) {
    return null;
  }

  const nonConsecutive = underCap.filter((name) => name !== previousBowler);
  const candidates = nonConsecutive.length > 0 ? nonConsecutive : underCap;

  let chosen = candidates[0];
  let minBalls = ballsByName.get(chosen) || 0;
  for (const name of candidates.slice(1)) {
    const b = ballsByName.get(name) || 0;
    if (b < minBalls) {
      chosen = name;
      minBalls = b;
    }
  }
  return chosen;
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
    currentBowler: pickNextBowler([], null, teamB, { teamA, teamB, teamAPlayers, teamBPlayers }),
    currentOverRuns: 0,
    currentOverLegalBalls: 0,
    nextBatterIndex: 2,
    lastSeq,
    target: null,
    firstInningsSummary: null,
    firstInningsBattingStats: [],
    firstInningsBowlingStats: [],
    battingStats: buildInitialBattingStats(teamAPlayers, teamA),
    bowlingStats: [],
  };
}

function describeDelivery({ extraType, isWicket, wicketType, runs, batter }) {
  if (isWicket && wicketType === "run-out") return `WICKET! ${batter} is run out.`;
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
  const bowlingStats = (matchState.bowlingStats || []).map((stat) => ({ ...stat }));

  const extraType = outcome.extraType || "none";
  const isWicket = outcome.type === "wicket";
  const wicketType = isWicket ? outcome.wicketType || null : null;
  const isRunOut = isWicket && wicketType === "run-out";
  const isWideOrNoBall = extraType === "wide" || extraType === "no-ball";
  const isByeOrLegBye = extraType === "bye" || extraType === "leg-bye";
  const isLegal = extraType === "none" || isByeOrLegBye;
  const batterRuns = !isWideOrNoBall && !isByeOrLegBye && !isWicket ? outcome.runs : 0;
  const totalDeliveryRuns = isWicket && !outcome.runs ? 0 : Number(outcome.runs) || 0;
  // Bowler is charged for bat runs, wides, and no-balls (never byes/leg-byes)
  const bowlerRunsConceded = isByeOrLegBye ? 0 : totalDeliveryRuns;
  const isBowlerWicket = isWicket && !isRunOut;

  const seq = matchState.lastSeq + 1;
  const batterName = matchState.striker;
  const existingBowler = matchState.currentBowler || null;
  const activeBowler =
    existingBowler &&
    (bowlingStats.find((b) => b.name === existingBowler)?.legalBalls || 0) <
      MAX_LEGAL_BALLS_PER_BOWLER
      ? existingBowler
      : pickNextBowler(bowlingStats, existingBowler, matchState.bowlingTeam, matchState);

  const preOver = Math.floor(matchState.legalBalls / BALLS_PER_OVER);
  const nextLegalBalls = matchState.legalBalls + (isLegal ? 1 : 0);
  const ballInOver = isLegal
    ? ((nextLegalBalls - 1) % BALLS_PER_OVER) + 1
    : (matchState.legalBalls % BALLS_PER_OVER);

  const nextTotalRuns = matchState.totalRuns + totalDeliveryRuns;
  const nextWickets = matchState.wickets + (isWicket ? 1 : 0);
  const nextOvers = formatOvers(nextLegalBalls);
  const nextRunRate = calculateRunRate(nextTotalRuns, nextLegalBalls);

  // Track exact runs & legal balls bowled in the current over for maiden detection
  const nextOverRuns = (Number(matchState.currentOverRuns) || 0) + bowlerRunsConceded;
  const nextOverLegalBalls =
    (Number(matchState.currentOverLegalBalls) || 0) + (isLegal ? 1 : 0);

  // Update striker batting statistics
  const batterIndex = battingStats.findIndex((s) => s.name === batterName);
  if (batterIndex !== -1) {
    const stat = battingStats[batterIndex];
    if (isLegal && extraType !== "wide") {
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

  // Update active bowler statistics (real persisted deliveries only)
  const overCompleted = isLegal && nextLegalBalls % BALLS_PER_OVER === 0;
  if (activeBowler) {
    const bowlerStat = ensureBowlerStat(
      bowlingStats,
      activeBowler,
      matchState.bowlingTeam
    );
    if (isLegal) {
      bowlerStat.legalBalls += 1;
      if (bowlerRunsConceded === 0) {
        bowlerStat.dots = (Number(bowlerStat.dots) || 0) + 1;
      }
    } else if (extraType === "wide") {
      bowlerStat.wides = (Number(bowlerStat.wides) || 0) + 1;
    } else if (extraType === "no-ball") {
      bowlerStat.noBalls = (Number(bowlerStat.noBalls) || 0) + 1;
    }
    bowlerStat.runsConceded += bowlerRunsConceded;
    if (isBowlerWicket) {
      bowlerStat.wickets += 1;
    }
    // Award maiden ONLY when a complete 6-legal-ball over finishes with 0 runs conceded
    if (overCompleted && nextOverLegalBalls === BALLS_PER_OVER && nextOverRuns === 0) {
      bowlerStat.maidens += 1;
    }
    bowlerStat.overs = formatOvers(bowlerStat.legalBalls);
    bowlerStat.economy = calculateEconomy(bowlerStat.runsConceded, bowlerStat.legalBalls);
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
  if (overCompleted && nextWickets < MAX_WICKETS && nextLegalBalls < MAX_LEGAL_BALLS) {
    [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
  }

  // Rotate bowler at end of over (never exceeding 4 overs / 24 legal balls)
  const nextBowler =
    overCompleted && nextWickets < MAX_WICKETS && nextLegalBalls < MAX_LEGAL_BALLS
      ? pickNextBowler(bowlingStats, activeBowler, matchState.bowlingTeam, matchState)
      : activeBowler;
  const nextCurrentOverRuns = overCompleted ? 0 : nextOverRuns;
  const nextCurrentOverLegalBalls = overCompleted ? 0 : nextOverLegalBalls;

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
    currentBowler: nextBowler,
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
    bowler: activeBowler,
    wicketType,
    runs: totalDeliveryRuns,
    batterRuns,
    extraType,
    isWicket,
    isLegal,
    description: describeDelivery({
      extraType,
      isWicket,
      wicketType,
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
    currentBowler: nextBowler,
    currentOverRuns: nextCurrentOverRuns,
    currentOverLegalBalls: nextCurrentOverLegalBalls,
    nextBatterIndex,
    lastSeq: seq,
    battingStats,
    bowlingStats,
  };

  if (inningsComplete && matchState.innings === 1) {
    // Switch from Innings 1 -> Innings 2 while preserving complete Innings 1 batting & bowling stats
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
      currentBowler: pickNextBowler([], null, newBowlingTeam, matchState),
      currentOverRuns: 0,
      currentOverLegalBalls: 0,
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
      firstInningsBattingStats: battingStats.map((s) => ({ ...s })),
      firstInningsBowlingStats: bowlingStats.map((s) => ({ ...s })),
      battingStats: buildInitialBattingStats(newPlayers, newBattingTeam),
      bowlingStats: [],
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
