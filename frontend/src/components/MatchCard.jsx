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
      className="kb-card-shadow group block overflow-hidden rounded-[12px] border border-kb-border bg-kb-surface p-4 hover:border-kb-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-indigo-500/30 bg-[var(--kb-ai-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-ai-text">
            Simulated Demo
          </span>
          <span className="text-[11px] font-medium text-kb-muted">
            T20 &bull; ID: {match.matchId}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
            isCached
              ? "border-amber-500/35 bg-[var(--kb-warning-soft)] text-kb-warning-text"
              : isLive
              ? "border-emerald-600/30 bg-[var(--kb-accent-soft)] text-kb-accent-text"
              : "border-kb-border bg-kb-surface-2 text-kb-muted"
          }`}
        >
          {isLive && (
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-kb-accent" />
          )}
          {isCached ? "Cached" : isLive ? "Live Sim" : match.status}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-base font-extrabold text-kb-text group-hover:text-kb-accent-text">
              <TeamFlag team={match.teamA} className="h-4 w-6" />
              {match.teamA}
            </span>
            <span className="text-xs font-semibold uppercase text-kb-subtle">vs</span>
            <span className="inline-flex items-center gap-1.5 text-base font-extrabold text-kb-text group-hover:text-kb-accent-text">
              <TeamFlag team={match.teamB} className="h-4 w-6" />
              {match.teamB}
            </span>
          </div>
          <p className="mt-1 text-xs text-kb-muted">
            Batting: <strong className="text-kb-text">{match.battingTeam}</strong>{" "}
            &bull; Innings {match.innings}
          </p>
        </div>

        <div className="sm:text-right">
          <div className="text-2xl font-black tabular-nums text-kb-text">
            {match.totalRuns}/{match.wickets}
          </div>
          <div className="text-xs font-semibold text-kb-muted">
            {match.overs} ov &bull; CRR {Number(match.runRate || 0).toFixed(2)}
          </div>
        </div>
      </div>

      {isChasing && (
        <div className="mt-3 rounded-lg border border-amber-500/25 bg-[var(--kb-warning-soft)] px-3 py-1.5 text-xs font-medium text-kb-warning-text">
          Target: <strong>{match.target}</strong> runs (need{" "}
          <strong>{Math.max(0, match.target - match.totalRuns)}</strong> more)
        </div>
      )}

      <div className="mt-4 flex items-center justify-between border-t border-kb-border-subtle pt-3 text-xs">
        <span className="text-kb-muted">Delivery #{match.lastSeq}</span>
        <span className="font-bold text-kb-accent-text group-hover:translate-x-0.5">
          Open Live Match Centre &rarr;
        </span>
      </div>
    </Link>
  );
}
