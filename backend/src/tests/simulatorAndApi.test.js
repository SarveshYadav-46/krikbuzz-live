import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import app from "../app.js";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import { CricketSimulator } from "../services/cricketSimulator.js";
import { createInitialMatchState } from "../services/cricketEngine.js";

function withServer(fn) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, async () => {
      try {
        const { port } = server.address();
        await fn(`http://127.0.0.1:${port}`);
        server.close(resolve);
      } catch (err) {
        server.close(() => reject(err));
      }
    });
  });
}

describe("Simulator Guard & Recovery Tests", () => {
  const originalReadyStateDesc = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    "readyState"
  );
  const originalMatchFindOne = Match.findOne;
  const originalMatchCreate = Match.create;
  const originalBallFindOne = Ball.findOne;

  afterEach(() => {
    Match.findOne = originalMatchFindOne;
    Match.create = originalMatchCreate;
    Ball.findOne = originalBallFindOne;
    if (originalReadyStateDesc) {
      Object.defineProperty(
        mongoose.connection,
        "readyState",
        originalReadyStateDesc
      );
    }
  });

  it("prevents duplicate simulator instances on repeated start() calls", async () => {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });

    const persisted = createInitialMatchState({ lastSeq: 12 });
    Match.findOne = () => ({ lean: async () => persisted });

    const sim = new CricketSimulator({ intervalMs: 60000 });
    const firstStart = await sim.start();
    const secondStart = await sim.start();

    assert.equal(firstStart, true);
    assert.equal(secondStart, false);
    assert.equal(sim.isRunning(), true);
    sim.stop();
    assert.equal(sim.isRunning(), false);
  });

  it("recovers existing persisted match state instead of resetting", async () => {
    const persisted = createInitialMatchState({ cycleNumber: 3, lastSeq: 45 });
    let createCalled = false;

    Match.findOne = () => ({ lean: async () => persisted });
    Match.create = async () => {
      createCalled = true;
      return persisted;
    };

    const sim = new CricketSimulator({ intervalMs: 60000 });
    const recovered = await sim.ensureMatchExists();

    assert.equal(createCalled, false);
    assert.equal(recovered.cycleNumber, 3);
    assert.equal(recovered.lastSeq, 45);
    assert.equal(recovered.inningsId, "cycle-3-inn-1");
  });

  it("prevents overlapping delivery processing when isProcessing is true", async () => {
    const sim = new CricketSimulator({ intervalMs: 60000 });
    sim.isProcessing = true;
    const result = await sim.generateAndPersistDelivery();
    assert.equal(result, null);
  });
});

describe("REST API Contract Tests", () => {
  const originalReadyStateDesc = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    "readyState"
  );
  const originalMatchFind = Match.find;
  const originalMatchFindOne = Match.findOne;
  const originalMatchExists = Match.exists;
  const originalBallFind = Ball.find;

  afterEach(() => {
    Match.find = originalMatchFind;
    Match.findOne = originalMatchFindOne;
    Match.exists = originalMatchExists;
    Ball.find = originalBallFind;
    if (originalReadyStateDesc) {
      Object.defineProperty(
        mongoose.connection,
        "readyState",
        originalReadyStateDesc
      );
    }
  });

  it("GET /api/health returns exact {'status':'ok'}", async () => {
    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/health`);
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.deepEqual(body, { status: "ok" });
    });
  });

  it("GET /api/health/details returns full diagnostics with KrikbuzzLiveDB", async () => {
    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/health/details`);
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.status, "ok");
      assert.equal(body.databaseName, "KrikbuzzLiveDB");
      assert.equal(typeof body.uptime, "number");
    });
  });

  it("validates match ID and since parameter properly", async () => {
    await withServer(async (baseUrl) => {
      const invalidIdRes = await fetch(`${baseUrl}/api/matches/bad$id!`);
      assert.equal(invalidIdRes.status, 400);

      const negSinceRes = await fetch(
        `${baseUrl}/api/matches/demo/balls?since=-5`
      );
      assert.equal(negSinceRes.status, 400);

      const strSinceRes = await fetch(
        `${baseUrl}/api/matches/demo/balls?since=abc`
      );
      assert.equal(strSinceRes.status, 400);
    });
  });

  it("returns balls ordered ascending after since and handles missing match", async () => {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });

    const sampleBalls = [
      { matchId: "demo", seq: 2, runs: 1 },
      { matchId: "demo", seq: 3, runs: 4 },
    ];

    Match.exists = async ({ matchId }) => (matchId === "demo" ? { _id: "1" } : null);
    Ball.find = (query) => {
      assert.equal(query.matchId, "demo");
      assert.deepEqual(query.seq, { $gt: 1 });
      return {
        sort: (sortObj) => {
          assert.deepEqual(sortObj, { seq: 1 });
          return {
            select: () => ({
              lean: async () => sampleBalls,
            }),
          };
        },
      };
    };

    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/matches/demo/balls?since=1`);
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.deepEqual(body, { balls: sampleBalls });

      const missingRes = await fetch(
        `${baseUrl}/api/matches/unknown/balls?since=0`
      );
      assert.equal(missingRes.status, 404);
    });
  });

  it("returns matches list and single match payload when DB is connected", async () => {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });

    const sampleMatch = createInitialMatchState({ lastSeq: 3 });
    Match.find = () => ({
      sort: () => ({
        select: () => ({
          lean: async () => [sampleMatch],
        }),
      }),
    });
    Match.findOne = ({ matchId }) => ({
      select: () => ({
        lean: async () => (matchId === "demo" ? sampleMatch : null),
      }),
    });

    await withServer(async (baseUrl) => {
      const listRes = await fetch(`${baseUrl}/api/matches`);
      const listBody = await listRes.json();
      assert.equal(listRes.status, 200);
      assert.equal(listBody.matches.length, 1);
      assert.equal(listBody.matches[0].matchId, "demo");

      const oneRes = await fetch(`${baseUrl}/api/matches/demo`);
      const oneBody = await oneRes.json();
      assert.equal(oneRes.status, 200);
      assert.equal(oneBody.match.teamA, "India");
      assert.equal(oneBody.match.teamB, "Australia");

      const missingRes = await fetch(`${baseUrl}/api/matches/nope`);
      assert.equal(missingRes.status, 404);
    });
  });
});
