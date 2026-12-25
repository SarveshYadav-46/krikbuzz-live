import mongoose from "mongoose";
import { WebSocket, WebSocketServer } from "ws";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import eventBus, { EVENTS } from "../utils/eventBus.js";

const MATCH_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const DEFAULT_WS_PATH = "/ws";
const DEFAULT_HEARTBEAT_MS = 30000;
const DEFAULT_MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB slow-client threshold
const DEFAULT_MAX_PAYLOAD_BYTES = 64 * 1024; // 64 KB inbound frame cap

let latestBroadcastStatsProvider = null;

export function getActiveWsBroadcastStats() {
  return typeof latestBroadcastStatsProvider === "function"
    ? latestBroadcastStatsProvider()
    : null;
}

const CLOSE_CODES = {
  NORMAL: 1000,
  GOING_AWAY: 1001,
  POLICY_VIOLATION: 1008,
  TRY_AGAIN_LATER: 1013,
};

/**
 * Validates the `matchId` and `since` query parameters on WebSocket upgrades.
 */
export function parseConnectionParams(requestUrl) {
  let parsedUrl;
  try {
    parsedUrl = new URL(requestUrl || "/", "http://localhost");
  } catch {
    return { valid: false, code: "INVALID_URL", message: "Malformed WebSocket URL." };
  }

  const matchId = parsedUrl.searchParams.get("matchId");
  if (!matchId || !MATCH_ID_PATTERN.test(matchId)) {
    return {
      valid: false,
      code: "INVALID_MATCH_ID",
      message:
        "Query parameter 'matchId' is required and must be 1-64 alphanumeric, '-' or '_' characters.",
    };
  }

  const rawSince = parsedUrl.searchParams.get("since");
  let since = 0;
  if (rawSince !== null && rawSince !== "") {
    if (!/^\d+$/.test(rawSince)) {
      return {
        valid: false,
        code: "INVALID_SINCE",
        message: "Query parameter 'since' must be a non-negative integer.",
      };
    }
    const parsedSince = Number(rawSince);
    if (!Number.isSafeInteger(parsedSince) || parsedSince < 0) {
      return {
        valid: false,
        code: "INVALID_SINCE",
        message: "Query parameter 'since' must be a safe non-negative integer.",
      };
    }
    since = parsedSince;
  }

  return { valid: true, matchId, since };
}

/**
 * Strips internal Mongoose fields from a ball document while preserving all domain data.
 */
function sanitizeBall(ball) {
  if (!ball || typeof ball !== "object") return ball;
  const plain = typeof ball.toObject === "function" ? ball.toObject() : ball;
  const { _id, __v, ...rest } = plain;
  return rest;
}

/**
 * Strips internal Mongoose fields from a match document.
 */
function sanitizeMatch(match) {
  if (!match || typeof match !== "object") return undefined;
  const plain = typeof match.toObject === "function" ? match.toObject() : match;
  const { __v, ...rest } = plain;
  return rest;
}

/**
 * Builds the canonical WebSocket ball message preserving all ball & scoreboard fields.
 */
export function buildBallMessage(
  ball,
  { match = undefined, replay = false, emittedAt = Date.now() } = {}
) {
  const cleanBall = sanitizeBall(ball);
  const message = {
    type: "ball",
    ...cleanBall,
    seq: cleanBall.seq,
    replay,
    emittedAt,
  };

  if (match) {
    message.match = sanitizeMatch(match);
  }

  return message;
}

/**
 * Attaches a WebSocket server at `/ws?matchId=<id>&since=<seq>` to an existing
 * Node HTTP server. Subscribes strictly to post-commit `eventBus` events and
 * never creates a simulator instance.
 */
export function attachWebSocketServer(
  httpServer,
  {
    path = DEFAULT_WS_PATH,
    heartbeatIntervalMs = DEFAULT_HEARTBEAT_MS,
    maxBufferedBytes = DEFAULT_MAX_BUFFERED_BYTES,
    maxPayloadBytes = DEFAULT_MAX_PAYLOAD_BYTES,
  } = {}
) {
  const wss = new WebSocketServer({
    server: httpServer,
    path,
    maxPayload: maxPayloadBytes,
  });

  /** @type {Map<string, Set<object>>} */
  const rooms = new Map();
  const broadcastHistory = [];
  let slowClientTerminations = 0;
  let peakBufferedBytes = 0;
  const disconnectReasons = {
    close_1000: 0,
    close_1001: 0,
    close_1006: 0,
    close_other: 0,
    stale_pong: 0,
    slow_client: 0,
    ws_error: 0,
    send_error: 0,
  };

  function recordCloseReason(code) {
    if (code === 1000) disconnectReasons.close_1000 += 1;
    else if (code === 1001) disconnectReasons.close_1001 += 1;
    else if (code === 1006) disconnectReasons.close_1006 += 1;
    else disconnectReasons.close_other += 1;
  }

  function addClientToRoom(clientState) {
    let room = rooms.get(clientState.matchId);
    if (!room) {
      room = new Set();
      rooms.set(clientState.matchId, room);
    }
    room.add(clientState);
  }

  function removeClientFromRoom(clientState) {
    clientState.closed = true;
    clientState.replayBuffer.length = 0;

    const room = rooms.get(clientState.matchId);
    if (!room) return;
    room.delete(clientState);
    if (room.size === 0) {
      rooms.delete(clientState.matchId);
    }
  }

  function safeSendJson(clientState, json) {
    if (clientState.closed) return false;
    const { ws } = clientState;
    if (ws.readyState !== WebSocket.OPEN) {
      removeClientFromRoom(clientState);
      return false;
    }

    // Protect server & healthy clients from stalled slow consumers
    if (ws.bufferedAmount > peakBufferedBytes) {
      peakBufferedBytes = ws.bufferedAmount;
    }
    if (ws.bufferedAmount > maxBufferedBytes) {
      slowClientTerminations += 1;
      disconnectReasons.slow_client += 1;
      console.warn(
        `[WS] Terminating slow client on match "${clientState.matchId}" (bufferedAmount=${ws.bufferedAmount}).`
      );
      removeClientFromRoom(clientState);
      ws.terminate();
      return false;
    }

    try {
      ws.send(json, (err) => {
        if (err && !clientState.closed) {
          disconnectReasons.send_error += 1;
          removeClientFromRoom(clientState);
          ws.terminate();
        }
      });
      return true;
    } catch {
      removeClientFromRoom(clientState);
      ws.terminate();
      return false;
    }
  }

  function sendErrorAndClose(ws, code, message, closeCode = CLOSE_CODES.POLICY_VIOLATION) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "error", code, message }));
      } catch {
        // Ignore send errors while closing invalid client
      }
      ws.close(closeCode, message.slice(0, 120));
    }
  }

  function deliverLiveToClient(clientState, entry) {
    if (clientState.closed) return;

    if (clientState.replaying) {
      clientState.replayBuffer.push(entry);
      return;
    }

    if (entry.seq <= clientState.lastSentSeq) {
      return;
    }

    if (safeSendJson(clientState, entry.json)) {
      clientState.lastSentSeq = entry.seq;
    }
  }

  /**
   * Handles a committed delivery from `cricketSimulator` via `eventBus`.
   * Serializes JSON once per broadcast for optimal multi-client fan-out.
   */
  const handleBallCreated = (payload) => {
    if (!payload?.matchId || !payload?.ball) return;

    const room = rooms.get(payload.matchId);
    if (!room || room.size === 0) return;

    const seq = payload.ball.seq;
    if (!Number.isInteger(seq) || seq < 1) return;

    const startHr = process.hrtime.bigint();
    const message = buildBallMessage(payload.ball, {
      match: payload.match,
      replay: false,
      emittedAt: Date.now(),
    });
    const entry = { seq, json: JSON.stringify(message) };
    const targets = Array.from(room);

    // Snapshot room iteration because slow clients may be removed mid-broadcast
    for (const clientState of targets) {
      deliverLiveToClient(clientState, entry);
    }

    const broadcastMs = Number(process.hrtime.bigint() - startHr) / 1e6;
    let maxBufferedAfter = 0;
    for (const cs of targets) {
      if (cs.ws && cs.ws.bufferedAmount > maxBufferedAfter) {
        maxBufferedAfter = cs.ws.bufferedAmount;
      }
    }
    if (maxBufferedAfter > peakBufferedBytes) {
      peakBufferedBytes = maxBufferedAfter;
    }
    broadcastHistory.push({
      seq,
      clientCount: targets.length,
      payloadBytes: Buffer.byteLength(entry.json, "utf8"),
      broadcastMs: Number(broadcastMs.toFixed(2)),
      maxBufferedBytes: maxBufferedAfter,
    });
    if (broadcastHistory.length > 60) {
      broadcastHistory.shift();
    }
  };

  /**
   * Broadcasts non-ball events (prediction_window, prediction_result,
   * leaderboard_update) strictly to clients of the matching room without
   * altering `lastSentSeq` or interfering with ball replay.
   */
  const broadcastRoomEvent = (matchId, message) => {
    if (!matchId || !message) return;
    const room = rooms.get(matchId);
    if (!room || room.size === 0) return;

    const json = JSON.stringify(message);
    for (const clientState of Array.from(room)) {
      if (clientState.closed) continue;
      safeSendJson(clientState, json);
    }
  };

  const handlePredictionWindow = (payload) => {
    if (!payload?.matchId || !payload?.window) return;
    broadcastRoomEvent(payload.matchId, {
      type: "prediction_window",
      matchId: payload.matchId,
      window: payload.window,
      timestamp: new Date().toISOString(),
    });
  };

  const handlePredictionResult = (payload) => {
    if (!payload?.matchId) return;
    broadcastRoomEvent(payload.matchId, {
      type: "prediction_result",
      matchId: payload.matchId,
      inningsId: payload.inningsId,
      innings: payload.innings,
      over: payload.over,
      actualRuns: payload.actualRuns,
      actualBucket: payload.actualBucket,
      results: payload.results || [],
      scoredAt: payload.scoredAt || new Date().toISOString(),
    });
  };

  const handleLeaderboardUpdate = (payload) => {
    if (!payload?.matchId) return;
    broadcastRoomEvent(payload.matchId, {
      type: "leaderboard_update",
      matchId: payload.matchId,
      leaderboard: payload.leaderboard || [],
      updatedAt: payload.updatedAt || new Date().toISOString(),
    });
  };

  const handleChatMessage = (payload) => {
    if (!payload?.matchId || !payload?.messageId) return;
    broadcastRoomEvent(payload.matchId, {
      type: "chat",
      messageId: payload.messageId,
      matchId: payload.matchId,
      userId: payload.userId,
      userName: payload.userName,
      text: payload.text,
      createdAt: payload.createdAt,
    });
  };

  const handleCommentaryUpdate = (payload) => {
    if (!payload?.matchId || !Number.isInteger(payload?.seq)) return;
    // Separate event tied to the ORIGINAL ball `seq` — does NOT mutate `lastSentSeq`
    broadcastRoomEvent(payload.matchId, {
      type: "commentary_update",
      matchId: payload.matchId,
      seq: payload.seq,
      commentary: payload.commentary,
      commentarySource: payload.commentarySource,
      commentaryProvider: payload.commentaryProvider || null,
      commentaryStatus: payload.commentaryStatus,
      updatedAt: payload.updatedAt,
    });
  };

  const handleInningsSummary = (payload) => {
    if (!payload?.matchId || !payload?.summary) return;
    broadcastRoomEvent(payload.matchId, {
      type: "innings_summary",
      matchId: payload.matchId,
      summary: payload.summary,
    });
  };

  eventBus.on(EVENTS.BALL_CREATED, handleBallCreated);
  eventBus.on(EVENTS.PREDICTION_WINDOW, handlePredictionWindow);
  eventBus.on(EVENTS.PREDICTION_RESULT, handlePredictionResult);
  eventBus.on(EVENTS.LEADERBOARD_UPDATE, handleLeaderboardUpdate);
  eventBus.on(EVENTS.CHAT_MESSAGE, handleChatMessage);
  eventBus.on(EVENTS.COMMENTARY_UPDATE, handleCommentaryUpdate);
  eventBus.on(EVENTS.INNINGS_SUMMARY, handleInningsSummary);

  wss.on("connection", async (ws, req) => {
    const params = parseConnectionParams(req.url);
    if (!params.valid) {
      sendErrorAndClose(ws, params.code, params.message, CLOSE_CODES.POLICY_VIOLATION);
      return;
    }

    if (mongoose.connection.readyState !== 1) {
      sendErrorAndClose(
        ws,
        "DB_UNAVAILABLE",
        "Database is temporarily unavailable. Please reconnect shortly.",
        CLOSE_CODES.TRY_AGAIN_LATER
      );
      return;
    }

    const { matchId, since } = params;

    // Register client IMMEDIATELY with replaying=true before any await
    // so live deliveries arriving during DB lookup/replay are buffered without gaps.
    const clientState = {
      ws,
      matchId,
      isAlive: true,
      replaying: true,
      replayBuffer: [],
      lastSentSeq: since,
      closed: false,
    };

    addClientToRoom(clientState);

    ws.on("pong", () => {
      clientState.isAlive = true;
    });

    ws.on("close", (code) => {
      recordCloseReason(code);
      removeClientFromRoom(clientState);
    });

    ws.on("error", () => {
      disconnectReasons.ws_error += 1;
      removeClientFromRoom(clientState);
    });

    // Optional lightweight ping/pong via JSON for browsers that can't inspect WS control frames
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === "ping") {
          safeSendJson(clientState, JSON.stringify({ type: "pong", ts: Date.now() }));
        }
      } catch {
        // Ignore non-JSON or malformed client frames safely
      }
    });

    try {
      const matchExists = await Match.exists({ matchId });
      if (clientState.closed) return;

      if (!matchExists) {
        removeClientFromRoom(clientState);
        sendErrorAndClose(
          ws,
          "MATCH_NOT_FOUND",
          `Match '${matchId}' not found.`,
          CLOSE_CODES.POLICY_VIOLATION
        );
        return;
      }

      // Send explicit ack before replay so client knows subscription succeeded
      safeSendJson(
        clientState,
        JSON.stringify({
          type: "connected",
          matchId,
          since,
          timestamp: new Date().toISOString(),
        })
      );

      // Replay every missing delivery strictly in ascending seq order
      const missedBalls = await Ball.find({
        matchId,
        seq: { $gt: since },
      })
        .sort({ seq: 1 })
        .select("-__v -_id")
        .lean();

      if (clientState.closed) return;

      // Replay every missing delivery strictly in ascending seq order.
      // Apply simple backpressure so large histories (e.g. thousands of balls)
      // flush cleanly over the TCP socket instead of tripping the 1 MB slow-client cap.
      const replayHighWaterMark = Math.max(64 * 1024, Math.floor(maxBufferedBytes / 2));
      const waitForDrain = async () => {
        let spins = 0;
        while (
          !clientState.closed &&
          ws.readyState === WebSocket.OPEN &&
          ws.bufferedAmount > replayHighWaterMark &&
          spins < 200
        ) {
          spins += 1;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      };

      let replayedCount = 0;
      for (const ball of missedBalls) {
        if (clientState.closed) return;
        if (!Number.isInteger(ball.seq) || ball.seq <= clientState.lastSentSeq) {
          continue;
        }

        if (ws.bufferedAmount > replayHighWaterMark) {
          await waitForDrain();
          if (clientState.closed) return;
        }

        const replayMessage = buildBallMessage(ball, {
          replay: true,
          emittedAt: Date.now(),
        });
        if (safeSendJson(clientState, JSON.stringify(replayMessage))) {
          clientState.lastSentSeq = ball.seq;
          replayedCount += 1;
        }
      }

      if (clientState.closed) return;

      // Synchronously drain buffered live deliveries and switch to live mode.
      // Because there is NO await between draining and flipping `replaying = false`,
      // there is zero race condition between replay completion and live broadcasting.
      if (clientState.replayBuffer.length > 0) {
        clientState.replayBuffer.sort((a, b) => a.seq - b.seq);
        for (const bufferedEntry of clientState.replayBuffer) {
          if (clientState.closed) return;
          if (bufferedEntry.seq <= clientState.lastSentSeq) {
            continue;
          }
          if (safeSendJson(clientState, bufferedEntry.json)) {
            clientState.lastSentSeq = bufferedEntry.seq;
          }
        }
        clientState.replayBuffer.length = 0;
      }

      clientState.replaying = false;

      safeSendJson(
        clientState,
        JSON.stringify({
          type: "replay_complete",
          matchId,
          replayedCount,
          lastSeq: clientState.lastSentSeq,
        })
      );
    } catch (error) {
      if (!clientState.closed) {
        console.error(
          `[WS] Error initializing client for match "${matchId}": ${error.message}`
        );
        removeClientFromRoom(clientState);
        sendErrorAndClose(
          ws,
          "REPLAY_FAILED",
          "Failed to replay missed deliveries. Please reconnect.",
          CLOSE_CODES.TRY_AGAIN_LATER
        );
      }
    }
  });

  // Periodic ping/pong heartbeat to detect and clean up stale/dead connections
  const heartbeatTimer = setInterval(() => {
    for (const room of rooms.values()) {
      for (const clientState of Array.from(room)) {
        if (clientState.closed || clientState.ws.readyState !== WebSocket.OPEN) {
          removeClientFromRoom(clientState);
          continue;
        }
        if (!clientState.isAlive) {
          disconnectReasons.stale_pong += 1;
          console.warn(
            `[WS] Terminating stale client on match "${clientState.matchId}" (missed pong).`
          );
          removeClientFromRoom(clientState);
          clientState.ws.terminate();
          continue;
        }
        clientState.isAlive = false;
        try {
          clientState.ws.ping();
        } catch {
          removeClientFromRoom(clientState);
          clientState.ws.terminate();
        }
      }
    }
  }, heartbeatIntervalMs);

  // Prevent heartbeat timer from keeping test processes alive unexpectedly
  if (typeof heartbeatTimer.unref === "function") {
    heartbeatTimer.unref();
  }

  function getClientCount(matchId) {
    if (matchId) {
      return rooms.get(matchId)?.size || 0;
    }
    let total = 0;
    for (const room of rooms.values()) {
      total += room.size;
    }
    return total;
  }

  function getBroadcastStats() {
    const recent = broadcastHistory;
    if (recent.length === 0) {
      return {
        connectedClients: getClientCount(),
        sampleCount: 0,
        last: null,
        avgBroadcastMs: null,
        maxBroadcastMs: null,
        avgPayloadBytes: null,
        peakBufferedBytes,
        slowClientTerminations,
        disconnectReasons: { ...disconnectReasons },
      };
    }
    const avgMs = recent.reduce((acc, e) => acc + e.broadcastMs, 0) / recent.length;
    const maxMs = Math.max(...recent.map((e) => e.broadcastMs));
    const avgBytes = recent.reduce((acc, e) => acc + e.payloadBytes, 0) / recent.length;
    return {
      connectedClients: getClientCount(),
      sampleCount: recent.length,
      last: recent[recent.length - 1],
      avgBroadcastMs: Number(avgMs.toFixed(2)),
      maxBroadcastMs: Number(maxMs.toFixed(2)),
      avgPayloadBytes: Math.round(avgBytes),
      peakBufferedBytes,
      slowClientTerminations,
      disconnectReasons: { ...disconnectReasons },
    };
  }

  latestBroadcastStatsProvider = getBroadcastStats;

  function close() {
    clearInterval(heartbeatTimer);
    if (latestBroadcastStatsProvider === getBroadcastStats) {
      latestBroadcastStatsProvider = null;
    }
    eventBus.off(EVENTS.BALL_CREATED, handleBallCreated);
    eventBus.off(EVENTS.PREDICTION_WINDOW, handlePredictionWindow);
    eventBus.off(EVENTS.PREDICTION_RESULT, handlePredictionResult);
    eventBus.off(EVENTS.LEADERBOARD_UPDATE, handleLeaderboardUpdate);
    eventBus.off(EVENTS.CHAT_MESSAGE, handleChatMessage);
    eventBus.off(EVENTS.COMMENTARY_UPDATE, handleCommentaryUpdate);
    eventBus.off(EVENTS.INNINGS_SUMMARY, handleInningsSummary);

    for (const room of rooms.values()) {
      for (const clientState of Array.from(room)) {
        removeClientFromRoom(clientState);
        if (clientState.ws.readyState === WebSocket.OPEN) {
          clientState.ws.close(CLOSE_CODES.GOING_AWAY, "Server shutting down");
        } else {
          clientState.ws.terminate();
        }
      }
    }
    rooms.clear();

    return new Promise((resolve) => {
      wss.close(() => resolve());
    });
  }

  return {
    wss,
    rooms,
    getClientCount,
    getBroadcastStats,
    close,
  };
}
