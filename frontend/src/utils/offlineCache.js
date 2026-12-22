/**
 * Public verified scorecard offline cache (localStorage).
 *
 * Strictly stores ONLY public match scoreboard snapshot and recent public balls.
 * NEVER caches authentication data, private API responses, or sensitive payloads.
 */
const CACHE_PREFIX = "krikbuzz_public_scorecard_v1_";
const MAX_CACHED_BALLS = 30;

export function saveCachedScorecard(matchId, match, balls = []) {
  if (!matchId || !match) return;
  try {
    const payload = {
      matchId,
      match,
      balls: Array.isArray(balls) ? balls.slice(-MAX_CACHED_BALLS) : [],
      cachedAt: new Date().toISOString(),
    };
    localStorage.setItem(`${CACHE_PREFIX}${matchId}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors safely
  }
}

export function loadCachedScorecard(matchId) {
  if (!matchId) return null;
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${matchId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.match || !parsed?.cachedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}
