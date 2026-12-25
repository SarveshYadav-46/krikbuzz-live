import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyDelivery,
  calculateEconomy,
  calculateRunRate,
  calculateStrikeRate,
  createInitialMatchState,
  formatOvers,
  MAX_LEGAL_BALLS,
  MAX_LEGAL_BALLS_PER_BOWLER,
  MAX_WICKETS,
} from "../services/cricketEngine.js";

describe("Cricket Engine Unit Tests", () => {
  it("calculates runs, fours, sixes, balls faced, and strike rate", () => {
    let state = createInitialMatchState();

    // Ball 1: FOUR by Rohit Sharma
    ({ nextMatchState: state } = applyDelivery(state, {
      type: "run",
      runs: 4,
      extraType: "none",
    }));
    assert.equal(state.totalRuns, 4);
    assert.equal(state.legalBalls, 1);
    assert.equal(state.battingStats[0].runs, 4);
    assert.equal(state.battingStats[0].balls, 1);
    assert.equal(state.battingStats[0].fours, 1);
    assert.equal(state.battingStats[0].strikeRate, 400);

    // Ball 2: SIX by Rohit Sharma (same striker after 4)
    ({ nextMatchState: state } = applyDelivery(state, {
      type: "run",
      runs: 6,
      extraType: "none",
    }));
    assert.equal(state.totalRuns, 10);
    assert.equal(state.legalBalls, 2);
    assert.equal(state.battingStats[0].runs, 10);
    assert.equal(state.battingStats[0].balls, 2);
    assert.equal(state.battingStats[0].sixes, 1);
    assert.equal(state.battingStats[0].strikeRate, 500);
  });

  it("handles wickets by marking striker out and bringing in next batter", () => {
    const state = createInitialMatchState();
    const initialStriker = state.striker;
    const expectedNextBatter = state.teamAPlayers[2];

    const { nextMatchState, ballEvent } = applyDelivery(state, {
      type: "wicket",
      runs: 0,
      extraType: "none",
    });

    assert.equal(ballEvent.isWicket, true);
    assert.equal(ballEvent.isLegal, true);
    assert.equal(nextMatchState.wickets, 1);
    assert.equal(nextMatchState.legalBalls, 1);
    assert.equal(nextMatchState.striker, expectedNextBatter);
    assert.equal(nextMatchState.nextBatterIndex, 3);

    const outBatterStat = nextMatchState.battingStats.find(
      (s) => s.name === initialStriker
    );
    assert.equal(outBatterStat.isOut, true);
    assert.equal(outBatterStat.balls, 1);
  });

  it("does not count wides or no-balls as legal deliveries or balls faced", () => {
    let state = createInitialMatchState();
    const striker = state.striker;

    // Wide
    let res = applyDelivery(state, {
      type: "extra",
      runs: 1,
      extraType: "wide",
    });
    state = res.nextMatchState;
    assert.equal(res.ballEvent.isLegal, false);
    assert.equal(res.ballEvent.extraType, "wide");
    assert.equal(state.totalRuns, 1);
    assert.equal(state.legalBalls, 0);
    assert.equal(state.overs, "0.0");
    assert.equal(state.striker, striker);
    assert.equal(state.battingStats[0].balls, 0);

    // No-ball
    res = applyDelivery(state, {
      type: "extra",
      runs: 1,
      extraType: "no-ball",
    });
    state = res.nextMatchState;
    assert.equal(res.ballEvent.isLegal, false);
    assert.equal(res.ballEvent.extraType, "no-ball");
    assert.equal(state.totalRuns, 2);
    assert.equal(state.legalBalls, 0);
    assert.equal(state.overs, "0.0");
    assert.equal(state.striker, striker);
    assert.equal(state.battingStats[0].balls, 0);
  });

  it("formats legal overs and computes run rate and strike rate accurately", () => {
    assert.equal(formatOvers(0), "0.0");
    assert.equal(formatOvers(5), "0.5");
    assert.equal(formatOvers(6), "1.0");
    assert.equal(formatOvers(13), "2.1");
    assert.equal(formatOvers(120), "20.0");

    assert.equal(calculateRunRate(0, 0), 0);
    assert.equal(calculateRunRate(12, 6), 12);
    assert.equal(calculateRunRate(15, 12), 7.5);
    assert.equal(calculateRunRate(10, 8), 7.5);

    assert.equal(calculateStrikeRate(0, 0), 0);
    assert.equal(calculateStrikeRate(30, 20), 150);
  });

  it("rotates strike on odd runs and at end of over", () => {
    let state = createInitialMatchState();
    const opener1 = state.striker;
    const opener2 = state.nonStriker;

    // 1 run -> rotate strike
    ({ nextMatchState: state } = applyDelivery(state, {
      type: "run",
      runs: 1,
      extraType: "none",
    }));
    assert.equal(state.striker, opener2);
    assert.equal(state.nonStriker, opener1);

    // 5 dot balls to finish the over -> end-of-over rotates strike back
    for (let i = 0; i < 5; i += 1) {
      ({ nextMatchState: state } = applyDelivery(state, {
        type: "run",
        runs: 0,
        extraType: "none",
      }));
    }
    assert.equal(state.overs, "1.0");
    assert.equal(state.striker, opener1);
    assert.equal(state.nonStriker, opener2);
  });

  it("switches innings after 20 overs with unique inningsId and preserves seq", () => {
    let state = createInitialMatchState();
    let lastTransition = null;
    let lastBall = null;

    for (let i = 0; i < MAX_LEGAL_BALLS; i += 1) {
      const res = applyDelivery(state, {
        type: "run",
        runs: 1,
        extraType: "none",
      });
      state = res.nextMatchState;
      lastBall = res.ballEvent;
      lastTransition = res.transition;
    }

    assert.equal(lastTransition, "innings_changed");
    assert.equal(lastBall.seq, MAX_LEGAL_BALLS);
    assert.equal(lastBall.scoreboard.overs, "20.0");
    assert.equal(lastBall.scoreboard.totalRuns, MAX_LEGAL_BALLS);

    assert.equal(state.innings, 2);
    assert.equal(state.inningsId, "cycle-1-inn-2");
    assert.equal(state.battingTeam, "Australia");
    assert.equal(state.totalRuns, 0);
    assert.equal(state.legalBalls, 0);
    assert.equal(state.target, MAX_LEGAL_BALLS + 1);
    assert.equal(state.lastSeq, MAX_LEGAL_BALLS);
  });

  it("completes innings on 10 wickets and cycles indefinitely with strictly increasing seq", () => {
    let state = createInitialMatchState();
    const seenInningsIds = new Set([state.inningsId]);
    let prevSeq = 0;

    // 10 wickets in innings 1 -> switch to innings 2
    for (let i = 0; i < MAX_WICKETS; i += 1) {
      const res = applyDelivery(state, {
        type: "wicket",
        runs: 0,
        extraType: "none",
      });
      assert.equal(res.ballEvent.seq, prevSeq + 1);
      prevSeq = res.ballEvent.seq;
      state = res.nextMatchState;
    }
    assert.equal(state.innings, 2);
    assert.equal(state.battingTeam, "Australia");
    assert.ok(!seenInningsIds.has(state.inningsId));
    seenInningsIds.add(state.inningsId);

    // 10 wickets in innings 2 -> cycle 2 starts with new unique inningsId
    for (let i = 0; i < MAX_WICKETS; i += 1) {
      const res = applyDelivery(state, {
        type: "wicket",
        runs: 0,
        extraType: "none",
      });
      assert.equal(res.ballEvent.seq, prevSeq + 1);
      prevSeq = res.ballEvent.seq;
      state = res.nextMatchState;
    }
    assert.equal(state.cycleNumber, 2);
    assert.equal(state.innings, 1);
    assert.equal(state.inningsId, "cycle-2-inn-1");
    assert.equal(state.battingTeam, "India");
    assert.equal(state.lastSeq, MAX_WICKETS * 2);
    assert.ok(!seenInningsIds.has(state.inningsId));
  });
});

describe("Bowling Statistics & T20 Rule Regression Tests", () => {
  it("calculates economy rate using actual legal deliveries only", () => {
    assert.equal(calculateEconomy(0, 0), 0);
    assert.equal(calculateEconomy(4, 0), 0);
    assert.equal(calculateEconomy(6, 6), 6);
    assert.equal(calculateEconomy(10, 8), 7.5);
    assert.equal(calculateEconomy(25, 24), 6.25);
  });

  it("charges wides and no-balls to bowler without incrementing legal balls or overs", () => {
    let state = createInitialMatchState();
    const openerBowler = state.currentBowler;
    assert.ok(openerBowler);

    ({ nextMatchState: state } = applyDelivery(state, {
      type: "extra",
      runs: 1,
      extraType: "wide",
    }));
    ({ nextMatchState: state } = applyDelivery(state, {
      type: "extra",
      runs: 1,
      extraType: "no-ball",
    }));

    let bowler = state.bowlingStats.find((b) => b.name === openerBowler);
    assert.equal(bowler.legalBalls, 0);
    assert.equal(bowler.overs, "0.0");
    assert.equal(bowler.runsConceded, 2);
    assert.equal(bowler.wides, 1);
    assert.equal(bowler.noBalls, 1);
    assert.equal(bowler.economy, 0);

    // 6 legal deliveries complete 1.0 over (total runs conceded = 2 + 4 = 6)
    ({ nextMatchState: state } = applyDelivery(state, {
      type: "run",
      runs: 4,
      extraType: "none",
    }));
    for (let i = 0; i < 5; i += 1) {
      ({ nextMatchState: state } = applyDelivery(state, {
        type: "run",
        runs: 0,
        extraType: "none",
      }));
    }

    bowler = state.bowlingStats.find((b) => b.name === openerBowler);
    assert.equal(bowler.legalBalls, 6);
    assert.equal(bowler.overs, "1.0");
    assert.equal(bowler.runsConceded, 6);
    assert.equal(bowler.maidens, 0);
    assert.equal(bowler.economy, 6);
    assert.equal(bowler.dots, 5);
    assert.notEqual(state.currentBowler, openerBowler);
  });

  it("awards maiden only on complete 6-legal-ball overs with zero runs conceded", () => {
    // 1. Clean 6-dot maiden
    let state = createInitialMatchState();
    const firstBowler = state.currentBowler;
    for (let i = 0; i < 6; i += 1) {
      ({ nextMatchState: state } = applyDelivery(state, {
        type: "run",
        runs: 0,
        extraType: "none",
      }));
    }
    const stat1 = state.bowlingStats.find((b) => b.name === firstBowler);
    assert.equal(stat1.maidens, 1);
    assert.equal(stat1.overs, "1.0");
    assert.equal(stat1.runsConceded, 0);

    // 2. Wide + 6 dots is NOT a maiden
    const secondBowler = state.currentBowler;
    ({ nextMatchState: state } = applyDelivery(state, {
      type: "extra",
      runs: 1,
      extraType: "wide",
    }));
    for (let i = 0; i < 6; i += 1) {
      ({ nextMatchState: state } = applyDelivery(state, {
        type: "run",
        runs: 0,
        extraType: "none",
      }));
    }
    const stat2 = state.bowlingStats.find((b) => b.name === secondBowler);
    assert.equal(stat2.maidens, 0);
    assert.equal(stat2.runsConceded, 1);
    assert.equal(stat2.overs, "1.0");
  });

  it("credits regular wickets to bowler but never credits run-outs", () => {
    let state = createInitialMatchState();
    const bowlerName = state.currentBowler;

    // Regular wicket
    let res = applyDelivery(state, {
      type: "wicket",
      runs: 0,
      extraType: "none",
      wicketType: "bowled",
    });
    state = res.nextMatchState;
    assert.equal(res.ballEvent.wicketType, "bowled");
    assert.equal(state.wickets, 1);
    assert.equal(state.bowlingStats.find((b) => b.name === bowlerName).wickets, 1);

    // Run-out -> team wicket increases, bowler wicket stays 1
    res = applyDelivery(state, {
      type: "wicket",
      runs: 0,
      extraType: "none",
      wicketType: "run-out",
    });
    state = res.nextMatchState;
    assert.equal(res.ballEvent.wicketType, "run-out");
    assert.equal(state.wickets, 2);
    assert.equal(state.bowlingStats.find((b) => b.name === bowlerName).wickets, 1);
  });

  it("enforces 4-over cap per bowler and preserves innings 1 bowling stats into innings 2", () => {
    let state = createInitialMatchState();
    let prevOverBowler = null;

    for (let ball = 0; ball < MAX_LEGAL_BALLS; ball += 1) {
      const overIdx = Math.floor(state.legalBalls / 6);
      const isOverStart = state.legalBalls % 6 === 0;
      if (isOverStart && overIdx > 0) {
        assert.notEqual(state.currentBowler, prevOverBowler);
      }
      prevOverBowler = state.currentBowler;
      ({ nextMatchState: state } = applyDelivery(state, {
        type: "run",
        runs: 1,
        extraType: "none",
      }));
    }

    assert.equal(state.innings, 2);
    assert.equal(state.firstInningsBowlingStats.length, 5);
    assert.equal(state.firstInningsBattingStats.length, 11);
    for (const bowler of state.firstInningsBowlingStats) {
      assert.ok(bowler.legalBalls <= MAX_LEGAL_BALLS_PER_BOWLER);
      assert.equal(bowler.overs, "4.0");
      assert.equal(bowler.runsConceded, 24);
      assert.equal(bowler.economy, 6);
    }
    assert.equal(state.bowlingStats.length, 0);
    assert.ok(state.currentBowler);
    assert.ok(state.teamAPlayers.includes(state.currentBowler));
  });

  it("handles legacy match records lacking bowling fields without false maidens", () => {
    const legacy = createInitialMatchState();
    legacy.legalBalls = 4; // mid-over (only 2 balls left in over 0)
    legacy.overs = "0.4";
    delete legacy.currentBowler;
    delete legacy.currentOverRuns;
    delete legacy.currentOverLegalBalls;
    delete legacy.bowlingStats;
    delete legacy.firstInningsBattingStats;
    delete legacy.firstInningsBowlingStats;

    let res = applyDelivery(legacy, { type: "run", runs: 0, extraType: "none" });
    let state = res.nextMatchState;
    const midBowler = res.ballEvent.bowler;
    assert.ok(midBowler);

    res = applyDelivery(state, { type: "run", runs: 0, extraType: "none" });
    state = res.nextMatchState;
    const stat = state.bowlingStats.find((b) => b.name === midBowler);
    assert.equal(stat.legalBalls, 2);
    assert.equal(stat.overs, "0.2");
    assert.equal(stat.maidens, 0); // must NOT award maiden for partial tracked over
    assert.equal(state.overs, "1.0");
  });

  it("does not award a maiden on an incomplete innings-ending over", () => {
    let state = createInitialMatchState();
    state.wickets = 9;
    const bowlerName = state.currentBowler;

    // 10th wicket falls on ball 1 of the over
    const res = applyDelivery(state, {
      type: "wicket",
      runs: 0,
      extraType: "none",
    });
    assert.equal(res.transition, "innings_changed");
    const savedBowler = res.nextMatchState.firstInningsBowlingStats.find(
      (b) => b.name === bowlerName
    );
    assert.equal(savedBowler.legalBalls, 1);
    assert.equal(savedBowler.overs, "0.1");
    assert.equal(savedBowler.maidens, 0);
    assert.equal(savedBowler.wickets, 1);
  });
});
