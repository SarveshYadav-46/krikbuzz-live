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

/**
 * Filters persisted ball deliveries strictly to the current cycle, innings, and over,
 * returning chronological deliveries plus placeholders to always show 6 legal-ball slots.
 */
export function buildCurrentOverSlots(match, balls = []) {
  const legalBalls = Number(match?.legalBalls) || 0;
  const currentOver = Math.floor(legalBalls / 6);
  const safeBalls = Array.isArray(balls) ? balls : [];

  const overDeliveries = safeBalls
    .filter((b) => {
      if (!b || b.over !== currentOver) return false;
      if (
        match?.cycleNumber != null &&
        b.cycleNumber != null &&
        b.cycleNumber !== match.cycleNumber
      ) {
        return false;
      }
      if (match?.inningsId && b.inningsId && b.inningsId !== match.inningsId) {
        return false;
      }
      if (match?.innings != null && b.innings != null && b.innings !== match.innings) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.seq - b.seq);

  const legalCount = overDeliveries.filter((b) => b.isLegal).length;
  const remainingCount = Math.max(0, 6 - legalCount);
  const placeholders = Array.from({ length: remainingCount }, (_, idx) => ({
    key: `ph-${currentOver}-${legalCount + idx + 1}`,
    overBallLabel: `${currentOver}.${legalCount + idx + 1}`,
  }));

  return { currentOver, overDeliveries, placeholders };
}

export default function CurrentBatters({ match, balls = [], onOpenScorecard }) {
  if (!match) return null;

  const stats = match.battingStats || [];
  const strikerRow =
    stats.find((p) => p.name === match.striker && !p.isOut) || null;
  const nonStrikerRow =
    stats.find((p) => p.name === match.nonStriker && !p.isOut) || null;

  const batters = [
    { name: match.striker, stats: strikerRow, isStriker: true },
    { name: match.nonStriker, stats: nonStrikerRow, isStriker: false },
  ].filter((b) => Boolean(b.name));

  const currentBowlerName = match.currentBowler || null;
  const { overDeliveries, placeholders } = buildCurrentOverSlots(match, balls);

  return (
    <section
      aria-label="Current batsmen"
      className="kb-card-shadow rounded-[12px] border border-kb-border bg-kb-surface p-3 sm:p-3.5"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-kb-muted">
          At the Crease
        </h2>
        {onOpenScorecard && (
          <button
            type="button"
            onClick={onOpenScorecard}
            className="text-[11px] font-semibold text-kb-accent-text hover:underline"
          >
            Full Scorecard &rarr;
          </button>
        )}
      </div>

      {batters.length === 0 ? (
        <p className="text-xs text-kb-muted">Waiting for batters...</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {batters.map(({ name, stats: row, isStriker }) => (
            <div
              key={name}
              className={`flex items-center justify-between gap-3 rounded-[10px] border px-3 py-2 ${
                isStriker
                  ? "border-kb-accent/35 bg-[var(--kb-accent-soft)]"
                  : "border-kb-border bg-kb-inset"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`truncate text-sm font-bold ${
                      isStriker ? "text-kb-accent-text" : "text-kb-text"
                    }`}
                  >
                    {name}
                    {isStriker ? "*" : ""}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                      isStriker
                        ? "bg-kb-accent text-kb-accent-fg"
                        : "bg-kb-surface-2 text-kb-muted"
                    }`}
                  >
                    {isStriker ? "Strike" : "Crease"}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-2.5 text-[11px] tabular-nums text-kb-muted">
                  <span>4s: <strong className="text-kb-text">{row?.fours ?? 0}</strong></span>
                  <span>6s: <strong className="text-kb-text">{row?.sixes ?? 0}</strong></span>
                  <span>SR: <strong className="text-kb-text">{Number(row?.strikeRate || 0).toFixed(1)}</strong></span>
                </div>
              </div>

              <div className="shrink-0 text-right tabular-nums">
                <div className="text-lg font-black leading-none text-kb-text">
                  {row?.runs ?? 0}
                </div>
                <div className="mt-0.5 text-[11px] text-kb-muted">
                  ({row?.balls ?? 0})
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Current Bowler & Current Over Deliveries strip */}
      <div className="mt-2 border-t border-kb-border-subtle pt-2">
        <div className="flex flex-col gap-2 rounded-[10px] border border-kb-border bg-kb-inset px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-kb-muted">
              Bowler
            </span>
            <span className="truncate text-xs font-bold text-kb-text sm:text-sm">
              {currentBowlerName ? `${currentBowlerName}*` : "Active Bowler"}
            </span>
            <span className="shrink-0 rounded bg-kb-surface-2 px-1.5 py-0.5 text-[9px] font-bold uppercase text-kb-muted">
              {match.bowlingTeam}
            </span>
          </div>

          <div
            aria-label="Current over deliveries"
            className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5 sm:justify-end sm:pb-0"
          >
            {overDeliveries.map((ball) => (
              <div
                key={ball.seq}
                className="flex shrink-0 flex-col items-center gap-0.5"
                title={`#${ball.seq} (${ball.over}.${ball.ball}) ${ball.batter}: ${ball.commentary || ball.description}`}
              >
                <span
                  className={`animate-fade-in inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 text-[11px] font-bold tabular-nums ${getDeliveryStyle(
                    ball
                  )}`}
                >
                  {getDeliveryLabel(ball)}
                </span>
                <span className="text-[9px] font-medium leading-none tabular-nums text-kb-muted">
                  {ball.over}.{ball.ball}
                </span>
              </div>
            ))}

            {placeholders.map((slot) => (
              <div
                key={slot.key}
                className="flex shrink-0 flex-col items-center gap-0.5"
                aria-label={`Upcoming delivery ${slot.overBallLabel}`}
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-kb-border bg-kb-surface/50" />
                <span className="text-[9px] font-medium leading-none tabular-nums text-kb-subtle">
                  {slot.overBallLabel}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
