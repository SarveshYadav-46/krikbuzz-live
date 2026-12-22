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
      className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center rounded-full border border-indigo-500/35 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
            Admin Console
          </span>
          <h1 className="mt-2 text-2xl font-extrabold text-white">
            Match Simulator Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Signed in as{" "}
            <strong className="text-slate-200">{user?.name}</strong> (
            {user?.email}) &bull; Role:{" "}
            <strong className="uppercase text-indigo-300">{user?.role}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadStatus({ silent: false })}
            disabled={loading}
            className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh Status"}
          </button>
          <Link
            to="/live"
            className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-slate-700"
          >
            Open Live Match &rarr;
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-5 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      {loading && !statusData && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-12 text-center text-sm text-slate-400">
          Loading live match &amp; simulator status from MongoDB...
        </div>
      )}

      {statusData && match && simulator && (
        <div className="space-y-6">
          {/* Simulator status strip */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <TeamFlag team={match.teamA} className="h-4 w-6" />
                  <h2 className="text-lg font-bold text-white">
                    {match.teamA} vs {match.teamB}
                  </h2>
                  <TeamFlag team={match.teamB} className="h-4 w-6" />
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-300">
                    ID: {match.matchId}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Innings {match.innings} ({match.inningsId}) &bull; Cycle #
                  {match.cycleNumber} &bull; Batting:{" "}
                  <strong className="text-slate-200">{match.battingTeam}</strong>
                </p>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase ${
                  simulator.running
                    ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                    : "border-amber-500/35 bg-amber-500/15 text-amber-300"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    simulator.running
                      ? "animate-pulse bg-emerald-400"
                      : "bg-amber-400"
                  }`}
                />
                {simulator.running ? "Auto-Loop Active" : "Manual Only"}
              </span>
            </div>

            <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Current Score
                </dt>
                <dd className="mt-1 text-2xl font-black tabular-nums text-white">
                  {match.totalRuns}/{match.wickets}
                </dd>
                <dd className="text-xs tabular-nums text-slate-400">
                  {match.overs} overs &bull; CRR{" "}
                  {Number(match.runRate || 0).toFixed(2)}
                </dd>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Last Sequence #
                </dt>
                <dd className="mt-1 text-2xl font-black tabular-nums text-emerald-300">
                  {match.lastSeq}
                </dd>
                <dd className="text-xs tabular-nums text-slate-400">
                  {statusData.ballCount} persisted balls
                </dd>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Loop Interval
                </dt>
                <dd className="mt-1 text-2xl font-black tabular-nums text-white">
                  {Math.round(simulator.intervalMs / 1000)}s
                </dd>
                <dd className="text-xs text-slate-400">
                  {simulator.intervalMs}ms tick
                </dd>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Lock State
                </dt>
                <dd className="mt-1 text-xl font-extrabold text-white">
                  {simulator.isProcessing ? "Busy" : "Ready"}
                </dd>
                <dd className="text-xs text-slate-400">
                  Singleton concurrency guard
                </dd>
              </div>
            </dl>
          </section>

          {/* Manual Delivery Control */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl">
            <h2 className="text-base font-bold text-white">
              Manual Simulation Control
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Calls{" "}
              <code className="rounded bg-slate-950 px-1.5 py-0.5 text-xs text-emerald-300">
                POST /api/matches/demo/simulate
              </code>{" "}
              using the existing singleton simulator service. Commits atomically
              to MongoDB Atlas and broadcasts live over WebSockets.
            </p>

            {feedback && (
              <div
                role={feedback.type === "error" ? "alert" : "status"}
                className={`mt-4 rounded-xl border px-4 py-3 text-sm font-medium ${
                  feedback.type === "success"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                }`}
              >
                {feedback.message}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleGenerateDelivery()}
                disabled={simulating}
                className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {simulating ? "Generating Delivery..." : "Generate Delivery"}
              </button>
              <span className="text-xs text-slate-400">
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
