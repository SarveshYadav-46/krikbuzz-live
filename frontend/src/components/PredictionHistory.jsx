export default function PredictionHistory({
  history = [],
  loading = false,
  error = null,
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-lg">
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-white">
            Your Prediction History
          </h2>
          <p className="text-xs text-slate-400">
            Newest first &bull; Auto-scored after each over
          </p>
        </div>
        <span className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300">
          {history.length} total
        </span>
      </div>

      {loading && history.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-400">
          Loading prediction history...
        </div>
      ) : error && history.length === 0 ? (
        <div className="p-6 text-center text-sm text-rose-300">{error}</div>
      ) : history.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-400">
          You have not made any predictions for this match yet.
        </div>
      ) : (
        <ul className="max-h-[360px] divide-y divide-slate-800/60 overflow-y-auto">
          {history.map((pred) => {
            const isScored = pred.status === "scored";
            return (
              <li
                key={pred._id || `${pred.inningsId}-${pred.over}`}
                className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-slate-800/30"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">
                      Over {pred.over + 1}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                      Inn {pred.innings} &bull; idx {pred.over}
                    </span>
                    <span className="rounded border border-slate-700 bg-slate-950/70 px-2 py-0.5 text-xs font-bold text-emerald-300">
                      {pred.bucket}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {isScored
                      ? `Actual: ${pred.actualRuns} runs (${pred.actualBucket})`
                      : "Waiting for over to finish..."}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  {isScored ? (
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                        pred.points === 10
                          ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                          : pred.points === 3
                          ? "border-amber-500/30 bg-amber-500/15 text-amber-300"
                          : "border-slate-700 bg-slate-800 text-slate-400"
                      }`}
                    >
                      +{pred.points} pts
                    </span>
                  ) : (
                    <span className="inline-block rounded-full border border-sky-500/30 bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-300">
                      Pending
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
