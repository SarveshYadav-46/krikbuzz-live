const DEFAULT_MAX_TX_RETRIES = 5;
const DEFAULT_MAX_COMMIT_RETRIES = 3;
const DEFAULT_BASE_BACKOFF_MS = 75;
const DEFAULT_MAX_BACKOFF_MS = 600;

const WRITE_CONFLICT_CODE = 112;
const MAX_TIME_MS_EXPIRED_CODE = 50;
const NO_SUCH_TRANSACTION_CODE = 251;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Extracts unique MongoDB error labels across standard driver properties.
 */
export function getErrorLabels(error) {
  if (!error || typeof error !== "object") return [];
  const labels = new Set();

  if (Array.isArray(error.errorLabels)) {
    for (const label of error.errorLabels) {
      if (label) labels.add(label);
    }
  }
  if (Array.isArray(error.errorResponse?.errorLabels)) {
    for (const label of error.errorResponse.errorLabels) {
      if (label) labels.add(label);
    }
  }

  return Array.from(labels);
}

/**
 * Checks whether a MongoDB error carries a specific error label.
 */
export function hasMongoErrorLabel(error, label) {
  if (!error || !label) return false;
  if (typeof error.hasErrorLabel === "function" && error.hasErrorLabel(label)) {
    return true;
  }
  return getErrorLabels(error).includes(label);
}

/**
 * Extracts structured diagnostic metadata from a MongoDB/Mongoose error.
 */
export function getMongoErrorDetails(error) {
  if (!error || typeof error !== "object") {
    return {
      code: null,
      codeName: null,
      labels: [],
      message: String(error),
    };
  }

  const code = error.code ?? error.errorResponse?.code ?? null;
  const codeName = error.codeName ?? error.errorResponse?.codeName ?? null;
  const labels = getErrorLabels(error);
  const message = error.message || error.errorResponse?.errmsg || "Unknown error";

  return { code, codeName, labels, message };
}

/**
 * Formats MongoDB transaction error details for clear production diagnostics.
 */
export function formatTransactionError(error) {
  const { code, codeName, labels, message } = getMongoErrorDetails(error);
  const parts = [];
  if (code !== null && code !== undefined) parts.push(`code=${code}`);
  if (codeName) parts.push(`codeName=${codeName}`);
  parts.push(`labels=[${labels.join(",")}]`);
  parts.push(`message="${message}"`);
  return parts.join(" ");
}

/**
 * Returns true if the error is safe to retry by aborting and restarting the transaction.
 */
export function isTransientTransactionError(error) {
  if (!error) return false;
  const { code, codeName } = getMongoErrorDetails(error);

  if (code === WRITE_CONFLICT_CODE || codeName === "WriteConflict") {
    return true;
  }
  if (code === NO_SUCH_TRANSACTION_CODE || codeName === "NoSuchTransaction") {
    return true;
  }
  return hasMongoErrorLabel(error, "TransientTransactionError");
}

/**
 * Returns true if commitTransaction result is uncertain and the commit command
 * itself should be retried on the same session (per MongoDB Transactions spec).
 */
export function isUnknownTransactionCommitResult(error) {
  if (!error) return false;
  const { code, codeName } = getMongoErrorDetails(error);

  if (code === MAX_TIME_MS_EXPIRED_CODE || codeName === "MaxTimeMSExpired") {
    return false;
  }
  return hasMongoErrorLabel(error, "UnknownTransactionCommitResult");
}

/**
 * Computes exponential backoff with full/partial jitter to reduce lockstep retries.
 */
export function computeBackoffDelayMs(
  attempt,
  {
    baseDelayMs = DEFAULT_BASE_BACKOFF_MS,
    maxDelayMs = DEFAULT_MAX_BACKOFF_MS,
    rng = Math.random,
  } = {}
) {
  const exp = Math.max(0, attempt - 1);
  const ceiling = Math.min(maxDelayMs, baseDelayMs * 2 ** exp);
  const randomFactor = 0.5 + Math.min(1, Math.max(0, rng())) * 0.5;
  return Math.max(1, Math.round(ceiling * randomFactor));
}

/**
 * Safely aborts an active transaction without letting secondary abort errors
 * (e.g. already-aborted or disconnected server) mask the original error.
 */
export async function safeAbortTransaction(session) {
  if (!session) return;
  try {
    if (typeof session.inTransaction === "function" && session.inTransaction()) {
      await session.abortTransaction();
    }
  } catch {
    // Ignore secondary abort failures so the original error drives retry/logging
  }
}

/**
 * Safely ends a client session without masking committed results or primary errors.
 */
export async function safeEndSession(session) {
  if (!session) return;
  try {
    await session.endSession();
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Runs a MongoDB transaction callback with:
 * - exponential backoff + jitter on TransientTransactionError / WriteConflict
 * - commitTransaction retries on UnknownTransactionCommitResult (same session)
 * - safe abort/end cleanup so secondary errors never mask root causes
 * - structured metadata passed to optional lifecycle hooks (`onRetry`, `onError`)
 *
 * The callback receives `(session, attempt)` and MUST be safe to re-execute on retry.
 */
export async function runWithTransactionRetry(
  startSession,
  operation,
  {
    maxTxRetries = DEFAULT_MAX_TX_RETRIES,
    maxCommitRetries = DEFAULT_MAX_COMMIT_RETRIES,
    baseDelayMs = DEFAULT_BASE_BACKOFF_MS,
    maxDelayMs = DEFAULT_MAX_BACKOFF_MS,
    rng = Math.random,
    sleep = defaultSleep,
    shouldRetry = () => true,
    onRetry = null,
  } = {}
) {
  let lastError = null;

  for (let attempt = 1; attempt <= maxTxRetries; attempt += 1) {
    const session = await startSession();
    let stage = "tx";

    try {
      session.startTransaction();
      const result = await operation(session, attempt);

      stage = "commit";
      let commitAttempt = 0;
      while (true) {
        try {
          await session.commitTransaction();
          return { result, attempts: attempt, commitAttempts: commitAttempt + 1 };
        } catch (commitError) {
          commitAttempt += 1;
          if (
            isUnknownTransactionCommitResult(commitError) &&
            commitAttempt < maxCommitRetries
          ) {
            const delayMs = computeBackoffDelayMs(commitAttempt, {
              baseDelayMs,
              maxDelayMs,
              rng,
            });
            if (typeof onRetry === "function") {
              onRetry({
                stage: "commit",
                attempt,
                maxTxRetries,
                commitAttempt,
                maxCommitRetries,
                delayMs,
                error: commitError,
              });
            }
            await sleep(delayMs);
            continue;
          }
          throw commitError;
        }
      }
    } catch (error) {
      await safeAbortTransaction(session);
      lastError = error;

      const retryAllowed =
        attempt < maxTxRetries &&
        shouldRetry(error) &&
        isTransientTransactionError(error) &&
        !isUnknownTransactionCommitResult(error);

      if (retryAllowed) {
        const delayMs = computeBackoffDelayMs(attempt, {
          baseDelayMs,
          maxDelayMs,
          rng,
        });
        if (typeof onRetry === "function") {
          onRetry({
            stage,
            attempt,
            maxTxRetries,
            commitAttempt: null,
            maxCommitRetries,
            delayMs,
            error,
          });
        }
        await sleep(delayMs);
        continue;
      }

      if (error && typeof error === "object") {
        error.txAttempt = attempt;
        error.txMaxRetries = maxTxRetries;
        error.txStage = stage;
      }
      throw error;
    } finally {
      await safeEndSession(session);
    }
  }

  throw lastError;
}
