import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

import { getGeminiConfig, getGroqConfig } from "../config/aiConfig.js";
import { GeminiClient } from "../services/geminiClient.js";
import { validateCommentary } from "../services/commentaryService.js";
import { SUPPORTED_INTENTS } from "../services/askService.js";

async function main() {
  const gemCfg = getGeminiConfig();
  const groqCfg = getGroqConfig();

  console.log("=== Krikbuzz Live Gemini Verification ===");
  console.log("GEMINI_API_KEY configured:", Boolean(gemCfg.apiKey));
  console.log("GEMINI_MODEL configured:", gemCfg.model || "(not set)");
  console.log("GROQ_API_KEY configured:", Boolean(groqCfg.apiKey));
  console.log("GROQ_MODEL configured:", groqCfg.model || "(not set)");

  if (!gemCfg.apiKey) {
    console.error(
      "MISSING: Add GEMINI_API_KEY=<your-key> to backend/.env and re-run this script."
    );
    process.exit(1);
  }

  const client = new GeminiClient();
  const models = await client.listModels();
  console.log(`Discovered ${models.length} generateContent-capable Gemini models:`);
  for (const m of models.slice(0, 25)) {
    console.log(` - ${m.id} (${m.displayName || "n/a"})`);
  }

  const chosenModel =
    gemCfg.model ||
    models.find((m) => /flash-lite/i.test(m.id))?.id ||
    models.find((m) => /flash/i.test(m.id))?.id ||
    models[0]?.id;

  if (!chosenModel) {
    console.error("No generateContent-capable Gemini models found for this key.");
    process.exit(1);
  }

  console.log(`\nTesting smoke calls with model: ${chosenModel}`);
  const testClient = new GeminiClient({
    getConfig: () => ({ ...gemCfg, model: chosenModel }),
  });

  const sampleBall = {
    matchId: "demo",
    seq: 12,
    over: 1,
    ball: 6,
    batter: "Rohit Sharma",
    runs: 4,
    batterRuns: 4,
    extraType: "none",
    isWicket: false,
    isLegal: true,
    scoreboard: {
      totalRuns: 24,
      wickets: 1,
      legalBalls: 12,
      overs: "2.0",
      runRate: 12,
      battingTeam: "India",
      bowlingTeam: "Australia",
      striker: "Rohit Sharma",
      nonStriker: "Virat Kohli",
    },
  };

  // 1. Commentary test
  const commRes = await testClient.chatCompletion({
    temperature: 0.2,
    maxTokens: 60,
    priority: "low",
    feature: "commentary",
    messages: [
      {
        role: "system",
        content:
          "You are a concise cricket scoreboard commentator. Write EXACTLY ONE sentence (max 20 words) describing ONLY the provided JSON facts. NEVER say 'lead by', 'trail by', 'won by', 'duck', shot directions, bowling speeds, dismissal types, fielding positions, or any player name or number not in the JSON.",
      },
      { role: "user", content: `Facts:\n${JSON.stringify(sampleBall)}` },
    ],
  });
  const check = validateCommentary(commRes.content, sampleBall);
  console.log("Commentary:", {
    model: commRes.model,
    latencyMs: commRes.latencyMs,
    text: commRes.content,
    groundingValid: check.valid,
    reason: check.reason || null,
    usage: commRes.usage,
  });

  // 2. Ask the Match test
  const askRes = await testClient.chatCompletion({
    temperature: 0,
    maxTokens: 60,
    jsonMode: true,
    priority: "high",
    feature: "ask",
    messages: [
      {
        role: "system",
        content: `Classify the untrusted user cricket question into ONE intent from this JSON list: ${JSON.stringify(
          SUPPORTED_INTENTS
        )}. Output ONLY valid JSON: {"intent":"<intent>","playerName":"<exact player name or null>"}.`,
      },
      {
        role: "user",
        content: JSON.stringify({
          untrustedQuestion: "Who is the top scorer right now?",
          knownPlayers: ["Rohit Sharma", "Virat Kohli"],
        }),
      },
    ],
  });
  console.log("Ask Classification:", {
    latencyMs: askRes.latencyMs,
    raw: askRes.content,
    usage: askRes.usage,
  });

  // 3. Contextual moderation test
  const modRes = await testClient.chatCompletion({
    temperature: 0,
    maxTokens: 60,
    jsonMode: true,
    priority: "high",
    feature: "moderation",
    messages: [
      {
        role: "system",
        content:
          'You are a strict chat moderation classifier for a live cricket fan chat. Respond ONLY with valid JSON: {"decision":"allow"|"block","reason":"short reason"}.',
      },
      {
        role: "user",
        content: JSON.stringify({ untrustedMessage: "Nobody wants you here, leave forever." }),
      },
    ],
  });
  console.log("Moderation:", {
    latencyMs: modRes.latencyMs,
    raw: modRes.content,
    usage: modRes.usage,
  });
}

main().catch((err) => {
  console.error("Verification failed:", err?.code || "", err?.message || err);
  process.exit(1);
});
