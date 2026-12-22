import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyDelivery,
  calculateRunRate,
  calculateStrikeRate,
  createInitialMatchState,
  formatOvers,
  MAX_LEGAL_BALLS,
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
