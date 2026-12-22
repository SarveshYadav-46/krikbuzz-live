import TeamFlag from "./TeamFlag";

function getBallBadgeStyle(ball) {
  if (ball.isWicket) return "bg-rose-500 text-white border-rose-400";
  if (ball.extraType === "wide")
    return "bg-amber-500/20 text-amber-300 border-amber-500/40";
  if (ball.extraType === "no-ball")
    return "bg-orange-500/20 text-orange-300 border-orange-500/40";
  if (ball.runs === 6) return "bg-purple-500 text-white border-purple-400";
  if (ball.runs === 4) return "bg-emerald-500 text-slate-950 border-emerald-400";
  if (ball.runs === 0) return "bg-slate-800 text-slate-300 border-slate-700";
  return "bg-sky-500/20 text-sky-200 border-sky-500/40";
}

function getBallShortLabel(ball) {
  if (ball.isWicket) return "W";
  if (ball.extraType === "wide") return "Wd";
  if (ball.extraType === "no-ball") return "Nb";
  return String(ball.runs);
}

export default function Scoreboard({
  match,
  recentBalls = [],
  isOffline = false,
  connectionStatus = "connected",
  lastUpdated = null,
}) {
  if (!match) return null;

  const isLiveStream = !isOffline && connectionStatus === "connected";
  const isReconnecting =
    !isOffline &&
    (connectionStatus === "reconnecting" || connectionStatus === "connecting");

  const isChasing = match.innings === 2 && match.target !== null;
  const runsNeeded = isChasing
    ? Math.max(0, match.target - match.totalRuns)
    : null;
  const ballsRemaining = isChasing ? Math.max(0, 120 - match.legalBalls) : null;
  const requiredRunRate =
    isChasing && ballsRemaining > 0
      ? Number((runsNeeded / (ballsRemaining / 6)).toFixed(2))
      : 0;
  const lastTwelve = recentBalls.slice(-12);

  return (
    <section
      aria-label="Match scoreboard"
      className="overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 shadow-2xl"
    >
      {/* Top match strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-slate-950/75 px-5 py-3 sm:px-7">
        <div className="flex flex-wrap items-center gap-2.5">
          {isOffline ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-3 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-300">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Cached (Offline)
            </span>
          ) : isReconnecting ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
              Reconnecting
            </span>
          ) : !isLiveStream ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/15 px-3 py-0.5 text-xs font-bold uppercase tracking-wide text-rose-300">
              <span className="h-2 w-2 rounded-full bg-rose-400" />
              Disconnected
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-0.5 text-xs font-bold uppercase tracking-wide text-emerald-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Live
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
            <TeamFlag team={match.teamA} className="h-4 w-5" />
            {match.teamA}
            <span className="text-slate-400">vs</span>
            <TeamFlag team={match.teamB} className="h-4 w-5" />
            {match.teamB}
          </span>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300">
            Innings {match.innings}
          </span>
        </div>

        <span className="text-xs font-medium text-slate-400">
          {lastUpdated && isOffline
            ? `Saved ${lastUpdated.toLocaleTimeString()} • `
            : ""}
          Cycle #{match.cycleNumber || 1} &bull; {match.inningsId}
        </span>
      </div>

      {/* Main score area */}
      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-3 lg:items-center">
        <div className="lg:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Batting Now
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <TeamFlag team={match.battingTeam} className="h-6 w-9" />
            <h2 className="text-2xl font-extrabold text-white sm:text-3xl">
              {match.battingTeam}
            </h2>
            <span className="text-4xl font-black tabular-nums tracking-tight text-white sm:text-5xl">
              {match.totalRuns}/{match.wickets}
            </span>
            <span className="text-lg font-semibold tabular-nums text-slate-400">
              ({match.overs} ov)
            </span>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              Bowling:
              <TeamFlag team={match.bowlingTeam} className="h-3.5 w-5" />
              <strong className="text-white">{match.bowlingTeam}</strong>
            </span>
            <span>
              Striker:{" "}
              <strong className="text-emerald-300">{match.striker}*</strong>
            </span>
            <span>
              Non-striker:{" "}
              <strong className="text-slate-100">{match.nonStriker}</strong>
            </span>
          </div>

          {isChasing && (
            <div className="mt-4 inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200">
              {match.firstInningsSummary && (
                <>
                  <span>
                    1st Inn ({match.firstInningsSummary.team}):{" "}
                    <strong>
                      {match.firstInningsSummary.runs}/
                      {match.firstInningsSummary.wickets}
                    </strong>{" "}
                    ({match.firstInningsSummary.overs})
                  </span>
                  <span className="text-amber-400/60">&bull;</span>
                </>
              )}
              <span>
                Target <strong>{match.target}</strong> &bull; Need{" "}
                <strong>{runsNeeded}</strong> in{" "}
                <strong>{ballsRemaining}</strong> balls &bull; RRR{" "}
                <strong>{requiredRunRate.toFixed(2)}</strong>
              </span>
            </div>
          )}
        </div>

        {/* Stat pills */}
        <div
          className={`grid gap-3 ${
            isChasing ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-2" : "grid-cols-3"
          }`}
        >
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5 text-center">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              CRR
            </div>
            <div className="mt-1 text-xl font-extrabold tabular-nums text-emerald-400">
              {Number(match.runRate || 0).toFixed(2)}
            </div>
          </div>
          {isChasing && (
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                RRR
              </div>
              <div className="mt-1 text-xl font-extrabold tabular-nums text-amber-200">
                {requiredRunRate.toFixed(2)}
              </div>
            </div>
          )}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5 text-center">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Overs
            </div>
            <div className="mt-1 text-xl font-extrabold tabular-nums text-white">
              {match.overs}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5 text-center">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Wkts
            </div>
            <div className="mt-1 text-xl font-extrabold tabular-nums text-white">
              {match.wickets}/10
            </div>
          </div>
        </div>
      </div>

      {/* Recent deliveries strip */}
      <div className="border-t border-slate-800/80 bg-slate-950/50 px-5 py-4 sm:px-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recent Deliveries
          </span>
          {lastTwelve.length === 0 ? (
            <span className="text-xs text-slate-400">
              Waiting for the next delivery...
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {lastTwelve.map((ball) => (
                <span
                  key={ball.seq}
                  title={`#${ball.seq} (${ball.over}.${ball.ball}) ${ball.batter}: ${ball.commentary || ball.description}`}
                  className={`animate-fade-in inline-flex h-8 min-w-8 items-center justify-center rounded-full border px-2 text-xs font-bold tabular-nums ${getBallBadgeStyle(
                    ball
                  )}`}
                >
                  {getBallShortLabel(ball)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
