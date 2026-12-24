import TeamFlag from "../TeamFlag";

function getDeliveryStyle(ball) {
  if (ball.isWicket) {
    return "bg-red-600 text-white border-red-500 dark:bg-red-500 dark:border-red-400";
  }
  if (ball.extraType === "wide" || ball.extraType === "no-ball") {
    return "bg-amber-500/15 text-amber-700 border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-400/40";
  }
  if (ball.runs === 6) {
    return "bg-purple-600 text-white border-purple-500 dark:bg-purple-500 dark:border-purple-400";
  }
  if (ball.runs === 4) {
    return "bg-emerald-600 text-white border-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:border-emerald-400";
  }
  if (ball.runs === 0) {
    return "bg-slate-200 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
  }
  return "bg-sky-500/15 text-sky-700 border-sky-500/35 dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-400/35";
}

function getDeliveryLabel(ball) {
  if (ball.isWicket) return "W";
  if (ball.extraType === "wide") return "Wd";
  if (ball.extraType === "no-ball") return "Nb";
  return String(ball.runs);
}

function getTeamShort(name) {
  if (!name) return "";
  const map = { india: "IND", australia: "AUS" };
  return map[name.toLowerCase()] || name.slice(0, 3).toUpperCase();
}

export default function CompactScoreboard({
  match,
  recentBalls = [],
  isOffline = false,
  connectionStatus = "connected",
}) {
  if (!match) return null;

  const isChasing = match.innings === 2 && match.target !== null;
  const runsNeeded = isChasing
    ? Math.max(0, match.target - match.totalRuns)
    : null;
  const ballsRemaining = isChasing ? Math.max(0, 120 - match.legalBalls) : null;
  const requiredRunRate =
    isChasing && ballsRemaining > 0
      ? Number((runsNeeded / (ballsRemaining / 6)).toFixed(2))
      : 0;

  const lastTen = recentBalls.slice(-10);

  const isLive = !isOffline && connectionStatus === "connected";
  const isReconnecting =
    !isOffline &&
    (connectionStatus === "reconnecting" || connectionStatus === "connecting");

  const statusText = isOffline
    ? "Cached (Offline)"
    : isReconnecting
    ? "Reconnecting"
    : isLive
    ? `Live • Inn ${match.innings}`
    : "Disconnected";

  const statusClass = isOffline || isReconnecting
    ? "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300"
    : isLive
    ? "border-emerald-600/25 bg-emerald-500/12 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300"
    : "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300";

  const bowlingSummary =
    isChasing && match.firstInningsSummary
      ? `${match.firstInningsSummary.runs}/${match.firstInningsSummary.wickets} (${match.firstInningsSummary.overs})`
      : "Yet to bat";

  return (
    <section
      aria-label="Live match scoreboard"
      className="kb-theme-surface shrink-0 border-b border-kb-border bg-kb-surface px-3 py-2.5 sm:px-4 md:py-3"
    >
      <div className="mx-auto flex max-w-full flex-col gap-2">
        {/* Row 1: Match teams, score, rate metrics, opponent */}
        <div className="grid grid-cols-1 items-center gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-4">
          {/* Batting Team + Score */}
          <div className="flex min-w-0 items-center justify-between gap-2 md:justify-start">
            <div className="flex min-w-0 items-center gap-2.5">
              <TeamFlag team={match.battingTeam} className="h-5 w-7 sm:h-6 sm:w-9" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-sm font-extrabold text-kb-text sm:text-base">
                    <span className="hidden sm:inline">{match.battingTeam}</span>
                    <span className="sm:hidden">{getTeamShort(match.battingTeam)}</span>
                  </span>
                  <span
                    key={`${match.totalRuns}-${match.wickets}`}
                    className="animate-score-pop text-2xl font-black leading-none tabular-nums tracking-tight text-kb-text sm:text-[28px]"
                  >
                    {match.totalRuns}/{match.wickets}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-kb-muted sm:text-sm">
                    ({match.overs} ov)
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-kb-muted">
                  <span className="truncate">
                    <strong className="text-kb-accent-text">{match.striker}*</strong>
                  </span>
                  <span className="truncate">{match.nonStriker}</span>
                </div>
              </div>
            </div>

            {/* Mobile status badge */}
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide md:hidden ${statusClass}`}
            >
              {isLive && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />}
              {isOffline ? "Cached" : isLive ? `Inn ${match.innings}` : "Sync"}
            </span>
          </div>

          {/* Center: Status + Key Run Rate Metrics */}
          <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-center md:gap-1">
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide md:inline-flex ${statusClass}`}
            >
              {isLive && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />}
              {statusText}
            </span>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:gap-2">
              <span className="inline-flex items-center gap-1 rounded-md border border-kb-border bg-kb-inset px-2 py-0.5 font-semibold tabular-nums text-kb-text">
                <span className="text-kb-muted">CRR</span>
                <span className="text-kb-accent-text">
                  {Number(match.runRate || 0).toFixed(2)}
                </span>
              </span>

              {isChasing && (
                <>
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                    <span>RRR</span>
                    <span>{requiredRunRate.toFixed(2)}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-kb-border bg-kb-inset px-2 py-0.5 font-semibold tabular-nums text-kb-text">
                    <span className="text-kb-muted">Target</span>
                    <span>{match.target}</span>
                  </span>
                </>
              )}

              {isChasing && (
                <span className="text-[11px] font-medium tabular-nums text-kb-muted">
                  Need <strong className="text-kb-text">{runsNeeded}</strong> in{" "}
                  <strong className="text-kb-text">{ballsRemaining}</strong>b
                </span>
              )}
            </div>
          </div>

          {/* Right: Bowling Team */}
          <div className="hidden min-w-0 items-center justify-end gap-2.5 text-right md:flex">
            <div className="min-w-0">
              <div className="flex items-center justify-end gap-1.5">
                <span className="text-sm font-bold text-kb-text">
                  {match.bowlingTeam}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] font-medium text-kb-muted">
                {bowlingSummary} &bull; Bowling
              </div>
              <div className="truncate text-[10px] text-kb-subtle">
                Cycle #{match.cycleNumber || 1} &bull; {match.inningsId}
              </div>
            </div>
            <TeamFlag team={match.bowlingTeam} className="h-5 w-7 sm:h-6 sm:w-9" />
          </div>
        </div>

        {/* Row 2: Recent deliveries strip */}
        <div className="flex items-center gap-2 border-t border-kb-border-subtle pt-2">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-kb-muted">
            Recent
          </span>
          {lastTen.length === 0 ? (
            <span className="text-[11px] text-kb-muted">
              Waiting for next delivery...
            </span>
          ) : (
            <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5">
              {lastTen.map((ball) => (
                <span
                  key={ball.seq}
                  title={`#${ball.seq} (${ball.over}.${ball.ball}) ${ball.batter}: ${ball.commentary || ball.description}`}
                  className={`animate-fade-in inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border px-1.5 text-[11px] font-bold tabular-nums ${getDeliveryStyle(
                    ball
                  )}`}
                >
                  {getDeliveryLabel(ball)}
                </span>
              ))}
            </div>
          )}

          {/* Compact bowling team info on mobile */}
          <div className="ml-auto flex shrink-0 items-center gap-1.5 text-[10px] font-semibold text-kb-muted md:hidden">
            <TeamFlag team={match.bowlingTeam} className="h-3.5 w-5" />
            <span>{getTeamShort(match.bowlingTeam)}</span>
            {!isChasing && <span className="hidden xs:inline">bowl</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
