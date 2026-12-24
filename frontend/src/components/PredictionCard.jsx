import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const BUCKET_OPTIONS = [
  { value: "0-5", label: "0–5 Runs", shortLabel: "0–5", hint: "Tight over / wicket" },
  { value: "6-10", label: "6–10 Runs", shortLabel: "6–10", hint: "Balanced over" },
  { value: "11+", label: "11+ Runs", shortLabel: "11+", hint: "Big boundary over" },
];

function WindowStatusBadge({ windowData, userPrediction }) {
  if (userPrediction?.status === "scored") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/30 bg-[var(--kb-accent-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-kb-accent-text">
        Scored (+{userPrediction.points} pts)
      </span>
    );
  }

  if (userPrediction?.status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/35 bg-[var(--kb-info-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-kb-info-text">
        Pending
      </span>
    );
  }

  if (windowData?.status === "open") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/30 bg-[var(--kb-accent-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-kb-accent-text">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-kb-accent" />
        Open
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-[var(--kb-warning-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-kb-warning-text">
      Locked
    </span>
  );
}

export default function PredictionCard({
  windowData,
  currentUser,
  isAuthenticated = false,
  isAdmin = false,
  loading,
  submitting,
  error,
  submitFeedback,
  lastResult,
  onSubmit,
  compact = false,
  onOpenFull,
}) {
  const [selectedBucket, setSelectedBucket] = useState("6-10");

  const userPrediction = windowData?.userPrediction || null;
  const canSubmit = isAuthenticated && !isAdmin;
  const isOpen = canSubmit && windowData?.status === "open" && !userPrediction;

  useEffect(() => {
    if (userPrediction?.bucket) {
      setSelectedBucket(userPrediction.bucket);
    }
  }, [userPrediction?.bucket]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!windowData || !isOpen || submitting) return;

    await onSubmit({
      innings: windowData.innings,
      over: windowData.over,
      bucket: selectedBucket,
      inningsId: windowData.inningsId,
      cycleNumber: windowData.cycleNumber,
    });
  };

  return (
    <section
      aria-label="Over Run Prediction"
      className="kb-card-shadow overflow-hidden rounded-[12px] border border-kb-border bg-kb-surface"
    >
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b border-kb-border ${compact ? "px-3 py-2" : "px-4 py-3"}`}>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-kb-text">
            {compact ? "Quick Prediction" : "Over Run Prediction"}
          </h2>
          <p className="text-[11px] text-kb-muted">
            Exact: <strong className="text-kb-accent-text">10</strong> &bull;
            Adjacent: <strong className="text-kb-warning-text">3</strong> &bull;
            Miss: <strong className="text-kb-text">0 pts</strong>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {windowData && (
            <WindowStatusBadge
              windowData={windowData}
              userPrediction={userPrediction}
            />
          )}
          {compact && onOpenFull && (
            <button
              type="button"
              onClick={onOpenFull}
              className="text-[11px] font-semibold text-kb-accent-text hover:underline"
            >
              Details &rarr;
            </button>
          )}
        </div>
      </div>

      <div className={compact ? "p-3" : "p-4"}>
        {loading && !windowData && (
          <div className="py-4 text-center text-xs text-kb-muted">
            Loading prediction window...
          </div>
        )}

        {!loading && error && !windowData && (
          <div className="rounded-lg border border-red-500/30 bg-[var(--kb-danger-soft)] p-3 text-xs text-kb-danger-text">
            {error}
          </div>
        )}

        {windowData && (
          <form onSubmit={handleSubmit} className={compact ? "space-y-2.5" : "space-y-3.5"}>
            {/* Over info bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kb-border bg-kb-inset px-3 py-2 text-[11px]">
              <div className="min-w-0">
                <span className="font-bold text-kb-text">
                  {windowData.isUpcomingOver
                    ? `Over ${windowData.displayOver} (Upcoming)`
                    : windowData.status === "open"
                    ? `Over ${windowData.displayOver}`
                    : `Over ${windowData.displayOver} (Locked)`}
                </span>
                {!compact && (
                  <span className="ml-1.5 text-kb-muted">
                    Inn {windowData.innings} &bull; idx <code>{windowData.over}</code>
                  </span>
                )}
              </div>
              {currentUser && !compact && (
                <span className="rounded bg-kb-surface-2 px-2 py-0.5 text-[10px] font-semibold text-kb-muted">
                  {currentUser.userName}
                </span>
              )}
            </div>

            {!compact && windowData.activeOverPrediction && (
              <div className="rounded-lg border border-indigo-500/30 bg-[var(--kb-ai-soft)] px-3 py-2 text-xs text-kb-ai-text">
                Active pick for <strong>Over {windowData.displayCurrentOver}</strong>:{" "}
                <strong>{windowData.activeOverPrediction.bucket}</strong> (
                <strong>{windowData.activeOverPrediction.status}</strong>)
              </div>
            )}

            {lastResult && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  lastResult.points === 10
                    ? "border-emerald-600/30 bg-[var(--kb-accent-soft)] text-kb-accent-text"
                    : lastResult.points === 3
                    ? "border-amber-500/30 bg-[var(--kb-warning-soft)] text-kb-warning-text"
                    : "border-kb-border bg-kb-inset text-kb-muted"
                }`}
              >
                Over {lastResult.displayOver}: <strong>{lastResult.actualRuns} runs</strong> ({lastResult.actualBucket}) &rarr;{" "}
                <strong>+{lastResult.points} pts</strong>
              </div>
            )}

            {/* Bucket selector */}
            <div className="grid grid-cols-3 gap-2">
              {BUCKET_OPTIONS.map((option) => {
                const isSelected = selectedBucket === option.value;
                const isUserPick = userPrediction?.bucket === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    disabled={!isOpen || submitting}
                    onClick={() => setSelectedBucket(option.value)}
                    className={`rounded-[10px] border text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent ${
                      compact ? "px-2.5 py-2 text-center" : "p-3"
                    } ${
                      isUserPick
                        ? "border-sky-500 bg-[var(--kb-info-soft)] ring-1 ring-sky-500/40"
                        : isSelected && isOpen
                        ? "border-kb-accent bg-[var(--kb-accent-soft)] ring-1 ring-kb-accent/40"
                        : "border-kb-border bg-kb-inset hover:border-kb-accent/60"
                    } ${!isOpen ? "cursor-not-allowed opacity-75" : ""}`}
                  >
                    <div className={`flex items-center gap-1 ${compact ? "justify-center" : "justify-between"}`}>
                      <span className="text-xs font-extrabold text-kb-text sm:text-sm">
                        {compact ? option.shortLabel : option.label}
                      </span>
                      {isUserPick && !compact && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-kb-info-text">
                          Picked
                        </span>
                      )}
                    </div>
                    {!compact && (
                      <p className="mt-0.5 text-[11px] text-kb-muted">{option.hint}</p>
                    )}
                  </button>
                );
              })}
            </div>

            {!compact && userPrediction && (
              <div className="rounded-lg border border-sky-500/30 bg-[var(--kb-info-soft)] px-3 py-2 text-xs text-kb-info-text">
                Pick <strong>{userPrediction.bucket}</strong> for Over{" "}
                {windowData.displayOver} is <strong>{userPrediction.status}</strong>.
              </div>
            )}

            {!compact && !userPrediction && windowData.status === "locked" && (
              <div className="rounded-lg border border-amber-500/30 bg-[var(--kb-warning-soft)] px-3 py-2 text-xs text-kb-warning-text">
                {windowData.lockReason || "Predictions are locked for this over."}{" "}
                Next opens when Over {windowData.displayOver + 1} begins.
              </div>
            )}

            {submitFeedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  submitFeedback.type === "success"
                    ? "border-emerald-600/30 bg-[var(--kb-accent-soft)] text-kb-accent-text"
                    : "border-red-500/30 bg-[var(--kb-danger-soft)] text-kb-danger-text"
                }`}
              >
                {submitFeedback.message}
              </div>
            )}

            {!isAuthenticated && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-500/30 bg-[var(--kb-ai-soft)] px-3 py-2 text-[11px] text-kb-ai-text">
                <span>Sign in as a fan to predict overs.</span>
                <div className="flex items-center gap-1.5">
                  <Link
                    to="/login"
                    state={{ from: "/live" }}
                    className="rounded-md bg-kb-accent px-2.5 py-1 text-[11px] font-bold text-kb-accent-fg hover:bg-kb-accent-hover"
                  >
                    Sign In
                  </Link>
                  {!compact && (
                    <Link
                      to="/register"
                      state={{ from: "/live" }}
                      className="rounded-md border border-indigo-500/40 px-2.5 py-1 text-[11px] font-semibold text-kb-ai-text hover:bg-indigo-500/10"
                    >
                      Register
                    </Link>
                  )}
                </div>
              </div>
            )}

            {isAuthenticated && isAdmin && (
              <div className="rounded-lg border border-amber-500/30 bg-[var(--kb-warning-soft)] px-3 py-2 text-[11px] text-kb-warning-text">
                Admins cannot submit fan predictions.{" "}
                <Link to="/admin" className="font-semibold underline">
                  Admin Console
                </Link>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {!compact && (
                <p className="text-[11px] text-kb-muted">
                  Locks on the 1st delivery of Over {windowData.displayOver} (incl. extras).
                </p>
              )}
              <button
                type="submit"
                disabled={!isOpen || submitting}
                className={`inline-flex items-center justify-center rounded-[10px] bg-kb-accent px-4 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover disabled:cursor-not-allowed disabled:bg-kb-surface-2 disabled:text-kb-subtle ${
                  compact ? "h-8 w-full" : "h-9 ml-auto"
                }`}
              >
                {submitting
                  ? "Submitting..."
                  : !isAuthenticated
                  ? "Sign In to Predict"
                  : isAdmin
                  ? "Fans Only"
                  : userPrediction
                  ? `Locked: ${userPrediction.bucket}`
                  : windowData.status === "locked"
                  ? "Window Locked"
                  : "Submit Prediction"}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
