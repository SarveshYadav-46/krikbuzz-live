import { Link } from "react-router-dom";

export default function PredictionHistory({
  history = [],
  loading = false,
  error = null,
  isAuthenticated = true,
}) {
  return (
    <section className="kb-card-shadow overflow-hidden rounded-[12px] border border-kb-border bg-kb-surface">
      <div className="flex items-center justify-between gap-2 border-b border-kb-border px-3.5 py-2.5 sm:px-4">
        <div>
          <h2 className="text-sm font-bold text-kb-text">Prediction History</h2>
          <p className="text-[11px] text-kb-muted">
            Newest first &bull; Auto-scored after each over
          </p>
        </div>
        <span className="rounded-md bg-kb-surface-2 px-2 py-0.5 text-[11px] font-semibold text-kb-muted">
          {history.length} total
        </span>
      </div>

      {!isAuthenticated ? (
        <div className="flex flex-col items-center gap-3 p-6 text-center">
          <p className="text-xs text-kb-muted">
            Sign in with your fan account to view your prediction history and earned points.
          </p>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              state={{ from: "/live" }}
              className="rounded-lg bg-kb-accent px-3.5 py-1.5 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              state={{ from: "/live" }}
              className="rounded-lg border border-kb-border bg-kb-inset px-3.5 py-1.5 text-xs font-semibold text-kb-text hover:border-kb-accent"
            >
              Register
            </Link>
          </div>
        </div>
      ) : loading && history.length === 0 ? (
        <div className="p-6 text-center text-xs text-kb-muted">
          Loading prediction history...
        </div>
      ) : error && history.length === 0 ? (
        <div className="p-6 text-center text-xs text-kb-danger-text">{error}</div>
      ) : history.length === 0 ? (
        <div className="p-6 text-center text-xs text-kb-muted">
          You have not made any predictions for this match yet.
        </div>
      ) : (
        <ul className="divide-y divide-kb-border-subtle">
          {history.map((pred) => {
            const isScored = pred.status === "scored";
            return (
              <li
                key={pred._id || `${pred.inningsId}-${pred.over}`}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-kb-inset sm:px-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-kb-text sm:text-[13px]">
                      Over {pred.over + 1}
                    </span>
                    <span className="rounded bg-kb-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-kb-muted">
                      Inn {pred.innings} &bull; idx {pred.over}
                    </span>
                    <span className="rounded border border-kb-border bg-kb-inset px-1.5 py-0.5 text-[11px] font-bold text-kb-accent-text">
                      {pred.bucket}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-kb-muted">
                    {isScored
                      ? `Actual: ${pred.actualRuns} runs (${pred.actualBucket})`
                      : "Waiting for over to finish..."}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  {isScored ? (
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                        pred.points === 10
                          ? "border-emerald-600/30 bg-[var(--kb-accent-soft)] text-kb-accent-text"
                          : pred.points === 3
                          ? "border-amber-500/30 bg-[var(--kb-warning-soft)] text-kb-warning-text"
                          : "border-kb-border bg-kb-surface-2 text-kb-muted"
                      }`}
                    >
                      +{pred.points} pts
                    </span>
                  ) : (
                    <span className="inline-block rounded-full border border-sky-500/30 bg-[var(--kb-info-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-kb-info-text">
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
