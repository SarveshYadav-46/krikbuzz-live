import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { WebSocket } from "ws";
import app from "../app.js";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";
import { attachWebSocketServer } from "../websocket/wsServer.js";
import { createInitialMatchState } from "../services/cricketEngine.js";

function makeSampleBall(matchId, seq, runs = 1) {
  return {
    matchId,
    seq,
    cycleNumber: 1,
    innings: 1,
    inningsId: "cycle-1-inn-1",
    over: Math.floor((seq - 1) / 6),
    ball: ((seq - 1) % 6) + 1,
    batter: "Rohit Sharma",
    runs,
    batterRuns: runs,
    extraType: "none",
    isWicket: false,
    isLegal: true,
    description: `${runs} run(s) by Rohit Sharma.`,
    scoreboard: {
      totalRuns: seq * runs,
      wickets: 0,
      legalBalls: seq,
      overs: `${Math.floor(seq / 6)}.${seq % 6}`,
      runRate: Number((runs * 6).toFixed(2)),
      battingTeam: "India",
      bowlingTeam: "Australia",
      innings: 1,
      inningsId: "cycle-1-inn-1",
      striker: "Rohit Sharma",
      nonStriker: "Shubman Gill",
    },
    timestamp: new Date(),
  };
}

function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.ceil((p / 100) * sortedValues.length) - 1
  );
  return sortedValues[Math.max(0, idx)];
}

async function startTestEnv(wsOptions = {}) {
  const server = http.createServer(app);
  const wsManager = attachWebSocketServer(server, {
    path: "/ws",
    heartbeatIntervalMs: 30000,
    ...wsOptions,
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const wsBaseUrl = `ws://127.0.0.1:${port}/ws`;

  return {
    server,
    wsManager,
    wsBaseUrl,
    cleanup: async () => {
      await wsManager.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function connectClient(url, wsOptions = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, wsOptions);
    const messages = [];
    let closedInfo = null;

    ws.on("message", (raw) => {
      const receivedAt = Date.now();
      const data = JSON.parse(raw.toString());
      messages.push({ data, receivedAt });
    });

    ws.on("close", (code, reason) => {
      closedInfo = { code, reason: reason.toString() };
    });

    const onOpen = () => {
      ws.off("error", onError);
      resolve({
        ws,
        messages,
        getClosedInfo: () => closedInfo,
      });
    };

    const onError = (err) => {
      ws.off("open", onOpen);
      reject(err);
    };

    ws.once("open", onOpen);
    ws.once("error", onError);
  });
}

function waitForCondition(predicate, timeoutMs = 4000, stepMs = 15) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      if (predicate()) {
        resolve();
        return;
      }
      if (Date.now() - started >= timeoutMs) {
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for condition.`));
        return;
      }
      setTimeout(check, stepMs);
    };
    check();
  });
}

describe("WebSocket Real-Time Integration & Load Tests", () => {
  const originalReadyStateDesc = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    "readyState"
  );
  const originalMatchExists = Match.exists;
  const originalBallFind = Ball.find;

  afterEach(() => {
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

  function mockDb({ validMatches = ["demo"], store = new Map() } = {}) {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });

    Match.exists = async ({ matchId }) =>
      validMatches.includes(matchId) ? { _id: "ok" } : null;

    Ball.find = (query) => {
      const list = (store.get(query.matchId) || []).filter(
        (b) => b.seq > (query.seq?.$gt ?? -1)
      );
      return {
        sort: () => ({
          select: () => ({
            lean: async () => [...list].sort((a, b) => a.seq - b.seq),
          }),
        }),
      };
    };
  }

  it("50 concurrent clients receive every ball with <1s latency, increasing seq, and zero duplicates", async () => {
    mockDb({ validMatches: ["demo"], store: new Map([["demo", []]]) });
    const env = await startTestEnv();

    try {
      const CLIENT_COUNT = 50;
      const BALL_COUNT = 5;
      const clients = await Promise.all(
        Array.from({ length: CLIENT_COUNT }, () =>
          connectClient(`${env.wsBaseUrl}?matchId=demo&since=0`)
        )
      );

      // Wait for all 50 clients to finish initial replay_complete
      await waitForCondition(() =>
        clients.every((c) => c.messages.some((m) => m.data.type === "replay_complete"))
      );
      assert.equal(env.wsManager.getClientCount("demo"), CLIENT_COUNT);

      const sampleMatch = createInitialMatchState({ lastSeq: 0 });
      for (let seq = 1; seq <= BALL_COUNT; seq += 1) {
        const ball = makeSampleBall("demo", seq, seq % 2 === 0 ? 4 : 1);
        eventBus.emit(EVENTS.BALL_CREATED, {
          matchId: "demo",
          ball,
          match: { ...sampleMatch, lastSeq: seq, totalRuns: ball.scoreboard.totalRuns },
        });
      }

      await waitForCondition(() =>
        clients.every(
          (c) => c.messages.filter((m) => m.data.type === "ball").length === BALL_COUNT
        )
      );

      const latencies = [];
      for (const client of clients) {
        const ballMsgs = client.messages.filter((m) => m.data.type === "ball");
        assert.equal(ballMsgs.length, BALL_COUNT);

        let prevSeq = 0;
        const seen = new Set();
        for (const { data, receivedAt } of ballMsgs) {
          assert.equal(data.type, "ball");
          assert.ok(Number.isInteger(data.seq));
          assert.ok(data.seq > prevSeq, "seq must strictly increase");
          assert.ok(!seen.has(data.seq), "duplicate seq detected");
          assert.ok(data.scoreboard, "scoreboard snapshot must be preserved");
          assert.equal(data.matchId, "demo");
          seen.add(data.seq);
          prevSeq = data.seq;

          const latencyMs = Math.max(0, receivedAt - data.emittedAt);
          latencies.push(latencyMs);
        }
      }

      latencies.sort((a, b) => a - b);
      const min = latencies[0];
      const max = latencies[latencies.length - 1];
      const sum = latencies.reduce((acc, v) => acc + v, 0);
      const avg = Number((sum / latencies.length).toFixed(2));
      const p95 = percentile(latencies, 95);

      console.log(
        `[LOAD TEST] 50 clients x ${BALL_COUNT} balls (${latencies.length} deliveries) -> min=${min}ms, avg=${avg}ms, p95=${p95}ms, max=${max}ms`
      );
      assert.ok(max < 1000, `Expected max latency < 1000ms, got ${max}ms`);

      for (const client of clients) {
        client.ws.close(1000);
      }
    } finally {
      await env.cleanup();
    }
  });

  it("recovers missed deliveries after disconnect and resumes live updates cleanly", async () => {
    const store = new Map([
      ["demo", [makeSampleBall("demo", 1), makeSampleBall("demo", 2)]],
    ]);
    mockDb({ validMatches: ["demo"], store });
    const env = await startTestEnv();

    try {
      const client1 = await connectClient(`${env.wsBaseUrl}?matchId=demo&since=0`);
      await waitForCondition(() =>
        client1.messages.some((m) => m.data.type === "replay_complete")
      );
      assert.deepEqual(
        client1.messages.filter((m) => m.data.type === "ball").map((m) => m.data.seq),
        [1, 2]
      );

      // Disconnect client after seq 2
      client1.ws.close(1000);
      await waitForCondition(() => env.wsManager.getClientCount("demo") === 0);

      // Store missed balls 3, 4, 5 while disconnected
      store.get("demo").push(
        makeSampleBall("demo", 3),
        makeSampleBall("demo", 4),
        makeSampleBall("demo", 5)
      );

      // Reconnect with since=2
      const client2 = await connectClient(`${env.wsBaseUrl}?matchId=demo&since=2`);
      await waitForCondition(() =>
        client2.messages.some((m) => m.data.type === "replay_complete")
      );

      const replayAck = client2.messages.find((m) => m.data.type === "replay_complete");
      assert.equal(replayAck.data.replayedCount, 3);
      assert.equal(replayAck.data.lastSeq, 5);

      // Emit live ball 6
      const ball6 = makeSampleBall("demo", 6);
      store.get("demo").push(ball6);
      eventBus.emit(EVENTS.BALL_CREATED, { matchId: "demo", ball: ball6 });

      await waitForCondition(
        () => client2.messages.filter((m) => m.data.type === "ball").length === 4
      );

      const seqs = client2.messages
        .filter((m) => m.data.type === "ball")
        .map((m) => m.data.seq);
      assert.deepEqual(seqs, [3, 4, 5, 6]);
      client2.ws.close(1000);
    } finally {
      await env.cleanup();
    }
  });

  it("buffers live balls during async replay, replays first, and deduplicates overlapping seq", async () => {
    Object.defineProperty(mongoose.connection, "readyState", {
      value: 1,
      configurable: true,
    });
    Match.exists = async () => ({ _id: "ok" });

    // Delay DB replay query so live deliveries arrive mid-replay
    Ball.find = () => ({
      sort: () => ({
        select: () => ({
          lean: async () => {
            await new Promise((r) => setTimeout(r, 80));
            return [
              makeSampleBall("demo", 1),
              makeSampleBall("demo", 2),
              makeSampleBall("demo", 3),
            ];
          },
        }),
      }),
    });

    const env = await startTestEnv();
    try {
      const client = await connectClient(`${env.wsBaseUrl}?matchId=demo&since=0`);

      // Wait briefly until client is registered in room (mid-replay)
      await waitForCondition(() => env.wsManager.getClientCount("demo") === 1);

      // Emit overlapping ball 3 + live balls 4 & 5 while DB replay is still pending
      eventBus.emit(EVENTS.BALL_CREATED, { matchId: "demo", ball: makeSampleBall("demo", 3) });
      eventBus.emit(EVENTS.BALL_CREATED, { matchId: "demo", ball: makeSampleBall("demo", 4) });
      eventBus.emit(EVENTS.BALL_CREATED, { matchId: "demo", ball: makeSampleBall("demo", 5) });

      await waitForCondition(() =>
        client.messages.some((m) => m.data.type === "replay_complete")
      );

      const ballMsgs = client.messages.filter((m) => m.data.type === "ball");
      assert.deepEqual(
        ballMsgs.map((m) => m.data.seq),
        [1, 2, 3, 4, 5]
      );
      // Balls 1-3 came from replay; 4-5 came from buffered live events after replay
      assert.deepEqual(
        ballMsgs.map((m) => m.data.replay),
        [true, true, true, false, false]
      );

      client.ws.close(1000);
    } finally {
      await env.cleanup();
    }
  });

  it("isolates connected clients by matchId", async () => {
    mockDb({ validMatches: ["demo", "other-match"], store: new Map() });
    const env = await startTestEnv();

    try {
      const demoClient = await connectClient(`${env.wsBaseUrl}?matchId=demo&since=0`);
      const otherClient = await connectClient(
        `${env.wsBaseUrl}?matchId=other-match&since=0`
      );

      await waitForCondition(
        () =>
          demoClient.messages.some((m) => m.data.type === "replay_complete") &&
          otherClient.messages.some((m) => m.data.type === "replay_complete")
      );

      eventBus.emit(EVENTS.BALL_CREATED, {
        matchId: "demo",
        ball: makeSampleBall("demo", 1),
      });
      eventBus.emit(EVENTS.BALL_CREATED, {
        matchId: "other-match",
        ball: makeSampleBall("other-match", 10),
      });

      await waitForCondition(
        () =>
          demoClient.messages.filter((m) => m.data.type === "ball").length === 1 &&
          otherClient.messages.filter((m) => m.data.type === "ball").length === 1
      );

      assert.equal(
        demoClient.messages.find((m) => m.data.type === "ball").data.matchId,
        "demo"
      );
      assert.equal(
        otherClient.messages.find((m) => m.data.type === "ball").data.matchId,
        "other-match"
      );

      demoClient.ws.close(1000);
      otherClient.ws.close(1000);
    } finally {
      await env.cleanup();
    }
  });

  it("rejects malformed connection parameters and unknown match IDs with 1008", async () => {
    mockDb({ validMatches: ["demo"], store: new Map() });
    const env = await startTestEnv();

    try {
      const invalidUrls = [
        `${env.wsBaseUrl}`,
        `${env.wsBaseUrl}?matchId=bad$id!`,
        `${env.wsBaseUrl}?matchId=demo&since=-1`,
        `${env.wsBaseUrl}?matchId=demo&since=abc`,
        `${env.wsBaseUrl}?matchId=missing-match&since=0`,
      ];

      for (const url of invalidUrls) {
        const client = await connectClient(url);
        await waitForCondition(() => client.getClosedInfo() !== null);
        assert.equal(client.getClosedInfo().code, 1008, `Expected 1008 for ${url}`);
        assert.ok(client.messages.some((m) => m.data.type === "error"));
      }
    } finally {
      await env.cleanup();
    }
  });

  it("cleans up stale connections when ping/pong heartbeat is missed", async () => {
    mockDb({ validMatches: ["demo"], store: new Map() });
    const env = await startTestEnv({ heartbeatIntervalMs: 60 });

    try {
      const healthy = await connectClient(`${env.wsBaseUrl}?matchId=demo&since=0`);
      const stale = await connectClient(`${env.wsBaseUrl}?matchId=demo&since=0`, {
        autoPong: false,
      });

      await waitForCondition(() => env.wsManager.getClientCount("demo") === 2);

      // Wait for stale client to miss pong and get terminated
      await waitForCondition(() => stale.getClosedInfo() !== null, 2000);
      assert.equal(env.wsManager.getClientCount("demo"), 1);
      assert.equal(healthy.getClosedInfo(), null);

      healthy.ws.close(1000);
    } finally {
      await env.cleanup();
    }
  });

  it("terminates slow clients over bufferedAmount threshold without stalling healthy clients", async () => {
    mockDb({ validMatches: ["demo"], store: new Map() });
    const env = await startTestEnv({ maxBufferedBytes: 50 });

    try {
      const healthy = await connectClient(`${env.wsBaseUrl}?matchId=demo&since=0`);
      const slow = await connectClient(`${env.wsBaseUrl}?matchId=demo&since=0`);

      await waitForCondition(
        () =>
          healthy.messages.some((m) => m.data.type === "replay_complete") &&
          slow.messages.some((m) => m.data.type === "replay_complete")
      );

      // Simulate severe backpressure on the server-side socket for `slow`
      const room = env.wsManager.rooms.get("demo");
      const serverSideSockets = Array.from(room);
      const target = serverSideSockets[1];
      Object.defineProperty(target.ws, "bufferedAmount", {
        get: () => 1024 * 1024,
        configurable: true,
      });

      eventBus.emit(EVENTS.BALL_CREATED, {
        matchId: "demo",
        ball: makeSampleBall("demo", 1),
      });

      await waitForCondition(() =>
        env.wsManager.getClientCount("demo") === 1
      );
      await waitForCondition(() =>
        healthy.messages.some((m) => m.data.type === "ball" && m.data.seq === 1)
      );

      healthy.ws.close(1000);
      slow.ws.close(1000);
    } finally {
      await env.cleanup();
    }
  });
});
