import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  fetchAdminStatusRequest,
  triggerSimulationRequest,
} from "../services/authService";
import TeamFlag from "../components/TeamFlag";

export default function AdminDashboard() {
  const { user } = useAuth();
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [simulating, setSimulating] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const loadStatus = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const data = await fetchAdminStatusRequest("demo");
      setStatusData(data);
      setError(null);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Unable to load admin match status."
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus({ silent: false });
  }, [loadStatus]);

  const handleGenerateDelivery = async () => {
    if (simulating) return;
    setSimulating(true);
    setFeedback(null);
    try {
      const res = await triggerSimulationRequest("demo");
      const ball = res.ball;
      setFeedback({
        type: "success",
        message: `Generated delivery #${ball.seq} (${ball.over}.${ball.ball}): ${ball.description}`,
      });
      await loadStatus({ silent: true });
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err.response?.data?.message ||
          err.message ||
          "Failed to generate delivery.",
      });
    } finally {
      setSimulating(false);
    }
  };

  const match = statusData?.match || null;
  const simulator = statusData?.simulator || null;

  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-8"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-[var(--kb-ai-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-ai-text">
            Admin Console
          </span>
          <h1 className="mt-1.5 text-xl font-extrabold text-kb-text">
            Match Simulator Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-kb-muted">
            Signed in as <strong className="text-kb-text">{user?.name}</strong> (
            {user?.email}) &bull; Role:{" "}
            <strong className="uppercase text-kb-ai-text">{user?.role}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadStatus({ silent: false })}
            disabled={loading}
            className="h-9 rounded-lg border border-kb-border bg-kb-surface px-3.5 text-xs font-semibold text-kb-text hover:border-kb-accent disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh Status"}
          </button>
          <Link
            to="/live"
            className="inline-flex h-9 items-center rounded-lg bg-kb-accent px-3.5 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover"
          >
            Open Live Match &rarr;
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-[12px] border border-red-500/35 bg-[var(--kb-danger-soft)] p-4 text-xs text-kb-danger-text"
        >
          {error}
        </div>
      )}

      {loading && !statusData && (
        <div className="rounded-[12px] border border-kb-border bg-kb-surface p-10 text-center text-xs text-kb-muted">
          Loading live match &amp; simulator status from MongoDB...
        </div>
      )}

      {statusData && match && simulator && (
        <div className="space-y-4">
          <section className="kb-card-shadow rounded-[12px] border border-kb-border bg-kb-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <TeamFlag team={match.teamA} className="h-4 w-6" />
                  <h2 className="text-base font-bold text-kb-text">
                    {match.teamA} vs {match.teamB}
                  </h2>
                  <TeamFlag team={match.teamB} className="h-4 w-6" />
                  <span className="rounded bg-kb-surface-2 px-2 py-0.5 text-[11px] font-semibold text-kb-muted">
                    ID: {match.matchId}
                  </span>
                </div>
                <p className="text-xs text-kb-muted">
                  Innings {match.innings} ({match.inningsId}) &bull; Cycle #
                  {match.cycleNumber} &bull; Batting:{" "}
                  <strong className="text-kb-text">{match.battingTeam}</strong>
                </p>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                  simulator.running
                    ? "border-emerald-600/30 bg-[var(--kb-accent-soft)] text-kb-accent-text"
                    : "border-amber-500/35 bg-[var(--kb-warning-soft)] text-kb-warning-text"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    simulator.running
                      ? "animate-pulse bg-kb-accent"
                      : "bg-kb-warning"
                  }`}
                />
                {simulator.running ? "Auto-Loop Active" : "Manual Only"}
              </span>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-kb-border bg-kb-inset p-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
                  Current Score
                </dt>
                <dd className="mt-1 text-xl font-black tabular-nums text-kb-text">
                  {match.totalRuns}/{match.wickets}
                </dd>
                <dd className="text-[11px] tabular-nums text-kb-muted">
                  {match.overs} ov &bull; CRR {Number(match.runRate || 0).toFixed(2)}
                </dd>
              </div>

              <div className="rounded-lg border border-kb-border bg-kb-inset p-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
                  Last Sequence #
                </dt>
                <dd className="mt-1 text-xl font-black tabular-nums text-kb-accent-text">
                  {match.lastSeq}
                </dd>
                <dd className="text-[11px] tabular-nums text-kb-muted">
                  {statusData.ballCount} persisted balls
                </dd>
              </div>

              <div className="rounded-lg border border-kb-border bg-kb-inset p-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
                  Loop Interval
                </dt>
                <dd className="mt-1 text-xl font-black tabular-nums text-kb-text">
                  {Math.round(simulator.intervalMs / 1000)}s
                </dd>
                <dd className="text-[11px] text-kb-muted">
                  {simulator.intervalMs}ms tick
                </dd>
              </div>

              <div className="rounded-lg border border-kb-border bg-kb-inset p-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
                  Lock State
                </dt>
                <dd className="mt-1 text-lg font-extrabold text-kb-text">
                  {simulator.isProcessing ? "Busy" : "Ready"}
                </dd>
                <dd className="text-[11px] text-kb-muted">
                  Singleton guard
                </dd>
              </div>
            </dl>
          </section>

          <section className="kb-card-shadow rounded-[12px] border border-kb-border bg-kb-surface p-4 sm:p-5">
            <h2 className="text-sm font-bold text-kb-text">
              Manual Simulation Control
            </h2>
            <p className="mt-1 text-xs text-kb-muted">
              Calls{" "}
              <code className="rounded bg-kb-inset px-1.5 py-0.5 text-[11px] text-kb-accent-text">
                POST /api/matches/demo/simulate
              </code>{" "}
              using the existing singleton simulator service. Commits atomically
              to MongoDB Atlas and broadcasts live over WebSockets.
            </p>

            {feedback && (
              <div
                role={feedback.type === "error" ? "alert" : "status"}
                className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                  feedback.type === "success"
                    ? "border-emerald-600/30 bg-[var(--kb-accent-soft)] text-kb-accent-text"
                    : "border-red-500/30 bg-[var(--kb-danger-soft)] text-kb-danger-text"
                }`}
              >
                {feedback.message}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleGenerateDelivery()}
                disabled={simulating}
                className="inline-flex h-10 items-center justify-center rounded-[10px] bg-kb-accent px-5 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {simulating ? "Generating Delivery..." : "Generate Delivery"}
              </button>
              <span className="text-xs text-kb-muted">
                Last checked:{" "}
                {new Date(statusData.checkedAt).toLocaleTimeString()}
              </span>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
