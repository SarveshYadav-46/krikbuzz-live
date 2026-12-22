import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const BUCKET_OPTIONS = [
  { value: "0-5", label: "0–5 Runs", hint: "Tight over / wicket" },
  { value: "6-10", label: "6–10 Runs", hint: "Balanced over" },
  { value: "11+", label: "11+ Runs", hint: "Big boundary over" },
];

function WindowStatusBadge({ windowData, userPrediction }) {
  if (userPrediction?.status === "scored") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
        Scored (+{userPrediction.points} pts)
      </span>
    );
  }

  if (userPrediction?.status === "pending") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-300">
        Pending Result
      </span>
    );
  }

  if (windowData?.status === "open") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
        Open
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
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
    <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-white">
            Over Run Prediction
          </h2>
          <p className="text-xs text-slate-400">
            Exact: <strong className="text-emerald-300">10 pts</strong> &bull;
            Adjacent: <strong className="text-amber-300">3 pts</strong> &bull;
            Miss: <strong className="text-slate-300">0 pts</strong>
          </p>
        </div>
        {windowData && (
          <WindowStatusBadge
            windowData={windowData}
            userPrediction={userPrediction}
          />
        )}
      </div>

      <div className="p-5">
        {loading && !windowData && (
          <div className="py-8 text-center text-sm text-slate-400">
            Loading prediction window...
          </div>
        )}

        {!loading && error && !windowData && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
            {error}
          </div>
        )}

        {windowData && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Over info bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs">
              <div className="space-y-1">
                <div>
                  <span className="font-semibold text-white">
                    {windowData.isUpcomingOver
                      ? `Predict Upcoming: Over ${windowData.displayOver}`
                      : windowData.status === "open"
                      ? `Predict Over ${windowData.displayOver}`
                      : `Over ${windowData.displayOver} (Locked)`}
                  </span>{" "}
                  <span className="text-slate-400">
                    (Innings {windowData.innings}, API index{" "}
                    <code>over: {windowData.over}</code>,{" "}
                    <code>{windowData.inningsId}</code>)
                  </span>
                </div>
                {windowData.isUpcomingOver && (
                  <p className="text-[11px] text-slate-400">
                    Over {windowData.displayCurrentOver} is currently in play
                    (locked). You can predict Over {windowData.displayOver} until
                    its 1st delivery.
                  </p>
                )}
              </div>
              {currentUser && (
                <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                  Playing as {currentUser.userName}
                </span>
              )}
            </div>

            {/* Active over pending prediction badge when user already predicted current over */}
            {windowData.activeOverPrediction && (
              <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
                Active pick for <strong>Over {windowData.displayCurrentOver}</strong>{" "}
                (in play):{" "}
                <strong>{windowData.activeOverPrediction.bucket}</strong> (
                <strong>{windowData.activeOverPrediction.status}</strong>).
              </div>
            )}

            {/* Last scored result toast */}
            {lastResult && (
              <div
                className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                  lastResult.points === 10
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : lastResult.points === 3
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                    : "border-slate-700 bg-slate-800/60 text-slate-300"
                }`}
              >
                Over {lastResult.displayOver} finished with{" "}
                <strong>{lastResult.actualRuns} runs</strong> (
                <strong>{lastResult.actualBucket}</strong>). Your pick:{" "}
                <strong>{lastResult.bucket}</strong> &rarr;{" "}
                <strong>+{lastResult.points} points</strong>!
              </div>
            )}

            {/* Bucket selector */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {BUCKET_OPTIONS.map((option) => {
                const isSelected = selectedBucket === option.value;
                const isUserPick = userPrediction?.bucket === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    disabled={!isOpen || submitting}
                    onClick={() => setSelectedBucket(option.value)}
                    className={`rounded-xl border p-4 text-left transition ${
                      isUserPick
                        ? "border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50"
                        : isSelected && isOpen
                        ? "border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/50"
                        : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                    } ${!isOpen ? "cursor-not-allowed opacity-75" : ""}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-base font-extrabold text-white">
                        {option.label}
                      </span>
                      {isUserPick && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                          Picked
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{option.hint}</p>
                  </button>
                );
              })}
            </div>

            {/* Lock reason / pending status */}
            {userPrediction && (
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
                Your prediction (<strong>{userPrediction.bucket}</strong>) for
                Over {windowData.displayOver} is{" "}
                <strong>{userPrediction.status}</strong>. Points calculate
                automatically once the over completes.
              </div>
            )}

            {!userPrediction && windowData.status === "locked" && (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                {windowData.lockReason ||
                  "Predictions are locked for this over."}{" "}
                Next window opens automatically when Over{" "}
                {windowData.displayOver + 1} begins.
              </div>
            )}

            {/* Submit feedback */}
            {submitFeedback && (
              <div
                className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
                  submitFeedback.type === "success"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                }`}
              >
                {submitFeedback.message}
              </div>
            )}

            {/* Guest / Admin notice */}
            {!isAuthenticated && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-200">
                <span>Sign in with a fan account to submit predictions.</span>
                <div className="flex items-center gap-2">
                  <Link
                    to="/login"
                    state={{ from: "/live" }}
                    className="rounded-lg bg-emerald-500 px-3 py-1 font-bold text-slate-950 transition hover:bg-emerald-400"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    state={{ from: "/live" }}
                    className="rounded-lg border border-indigo-400/40 px-3 py-1 font-semibold text-indigo-100 hover:bg-indigo-500/20"
                  >
                    Register
                  </Link>
                </div>
              </div>
            )}

            {isAuthenticated && isAdmin && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                Admin accounts cannot submit fan predictions. Use the{" "}
                <Link to="/admin" className="font-semibold underline">
                  Admin Dashboard
                </Link>{" "}
                to manage the simulator.
              </div>
            )}

            {/* Submit button */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-400">
                Open throughout the current over &bull; Locks on the 1st
                delivery of Over {windowData.displayOver} (incl. wides &amp;
                no-balls).
              </p>
              <button
                type="submit"
                disabled={!isOpen || submitting}
                className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                {submitting
                  ? "Submitting..."
                  : !isAuthenticated
                  ? "Sign In to Predict"
                  : isAdmin
                  ? "Fans Only"
                  : userPrediction
                  ? "Prediction Submitted"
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
