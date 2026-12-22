import { Link } from "react-router-dom";
import TeamFlag from "./TeamFlag";

export default function MatchCard({ match }) {
  if (!match) return null;

  const targetHref = `/matches/${encodeURIComponent(match.matchId)}`;
  const isCached = match.status === "cached";
  const isLive = match.status === "live";
  const isChasing = match.innings === 2 && match.target !== null;

  return (
    <Link
      to={targetHref}
      className="group block overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900/90 to-slate-950 p-6 shadow-xl transition hover:border-emerald-500/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-300">
            Simulated Demo
          </span>
          <span className="text-xs font-medium text-slate-400">
            T20 &bull; ID: {match.matchId}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
            isCached
              ? "border border-amber-500/35 bg-amber-500/15 text-amber-300"
              : isLive
              ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
              : "border border-slate-700 bg-slate-800 text-slate-300"
          }`}
        >
          {isLive && (
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          )}
          {isCached ? "Cached" : isLive ? "Live Sim" : match.status}
        </span>
      </div>

      <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-lg font-extrabold text-white transition group-hover:text-emerald-300">
              <TeamFlag team={match.teamA} className="h-4 w-6" />
              {match.teamA}
            </span>
            <span className="text-xs font-semibold uppercase text-slate-500">
              vs
            </span>
            <span className="inline-flex items-center gap-1.5 text-lg font-extrabold text-white transition group-hover:text-emerald-300">
              <TeamFlag team={match.teamB} className="h-4 w-6" />
              {match.teamB}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-400">
            Batting:{" "}
            <strong className="text-slate-100">{match.battingTeam}</strong>{" "}
            &bull; Innings {match.innings}
          </p>
        </div>

        <div className="sm:text-right">
          <div className="text-3xl font-black tabular-nums text-white">
            {match.totalRuns}/{match.wickets}
          </div>
          <div className="text-xs font-semibold text-slate-400">
            {match.overs} ov &bull; CRR {Number(match.runRate || 0).toFixed(2)}
          </div>
        </div>
      </div>

      {isChasing && (
        <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200">
          Target: <strong>{match.target}</strong> runs (need{" "}
          <strong>{Math.max(0, match.target - match.totalRuns)}</strong> more)
        </div>
      )}

      <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3.5 text-xs">
        <span className="text-slate-400">Delivery #{match.lastSeq}</span>
        <span className="font-bold text-emerald-400 transition group-hover:translate-x-0.5">
          Open Live Match Centre &rarr;
        </span>
      </div>
    </Link>
  );
}
