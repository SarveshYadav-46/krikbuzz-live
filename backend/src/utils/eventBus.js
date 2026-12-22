import { EventEmitter } from "node:events";

/**
 * Internal application event bus.
 * Part 3 WebSocket layer subscribes to post-commit events.
 * Events are emitted strictly after MongoDB transactions commit.
 */
class KrikbuzzEventBus extends EventEmitter {}

const eventBus = new KrikbuzzEventBus();
eventBus.setMaxListeners(50);

export const EVENTS = {
  BALL_CREATED: "ball:created",
  INNINGS_CHANGED: "innings:changed",
  MATCH_CYCLED: "match:cycled",
  PREDICTION_WINDOW: "prediction:window",
  PREDICTION_RESULT: "prediction:result",
  LEADERBOARD_UPDATE: "leaderboard:update",
  CHAT_MESSAGE: "chat:message",
  COMMENTARY_UPDATE: "commentary:update",
  INNINGS_SUMMARY: "innings:summary",
};

export default eventBus;
