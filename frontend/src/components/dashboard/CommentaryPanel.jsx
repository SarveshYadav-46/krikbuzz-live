function getOutcomePill(ball) {
  if (ball.isWicket) {
    return {
      label: "W",
      className:
        "bg-red-600 text-white border-red-500 dark:bg-red-500/20 dark:text-red-300 dark:border-red-500/40",
    };
  }
  if (ball.extraType === "wide") {
    return {
      label: "Wd",
      className:
        "bg-amber-500/15 text-amber-700 border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40",
    };
  }
  if (ball.extraType === "no-ball") {
    return {
      label: "Nb",
      className:
        "bg-amber-500/15 text-amber-700 border-amber-500/40 dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-500/40",
    };
  }
  if (ball.runs === 6) {
    return {
      label: "6",
      className:
        "bg-purple-600 text-white border-purple-500 dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/40",
    };
  }
  if (ball.runs === 4) {
    return {
      label: "4",
      className:
        "bg-emerald-600 text-white border-emerald-500 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40",
    };
  }
  if (ball.runs === 0) {
    return {
      label: "0",
      className:
        "bg-slate-200 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    };
  }
  return {
    label: String(ball.runs),
    className:
      "bg-sky-500/15 text-sky-700 border-sky-500/35 dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-500/40",
  };
}

export default function CommentaryPanel({ balls = [], className = "" }) {
  const orderedBalls = [...balls].reverse();
  const keyEvents = orderedBalls
    .filter((b) => b.isWicket || b.runs === 4 || b.runs === 6)
    .slice(0, 4);

  return (
    <section
      aria-label="Live ball-by-ball commentary"
      className={`kb-card-shadow flex min-h-[260px] flex-col overflow-hidden rounded-[12px] border border-kb-border bg-kb-surface ${className}`}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-kb-border px-3.5 py-2.5">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-kb-text">
            Ball-by-Ball Commentary
          </h2>
          <p className="text-[11px] text-kb-muted">
            Newest first &bull; Sequence tracked
          </p>
        </div>
        <span className="shrink-0 rounded-md bg-kb-surface-2 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-kb-muted">
          {balls.length} balls
        </span>
      </div>

      {/* Recent key match events strip */}
      {keyEvents.length > 0 && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-kb-border-subtle bg-kb-inset px-3.5 py-2">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-kb-muted">
            Events
          </span>
          {keyEvents.map((ev) => (
            <span
              key={`ev-${ev.seq}`}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                ev.isWicket
                  ? "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
                  : ev.runs === 6
                  ? "border-purple-500/35 bg-purple-500/10 text-purple-700 dark:text-purple-300"
                  : "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              }`}
            >
              <span className="font-bold">
                {ev.isWicket ? "W" : ev.runs === 6 ? "6" : "4"}
              </span>
              <span className="tabular-nums">
                {ev.over}.{ev.ball}
              </span>
              <span className="max-w-[90px] truncate">{ev.batter}</span>
            </span>
          ))}
        </div>
      )}

      {/* Independently scrolling commentary feed */}
      {orderedBalls.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-kb-muted">
          No deliveries recorded yet. New balls appear every few seconds.
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-kb-border-subtle overflow-y-auto">
          {orderedBalls.map((ball) => {
            const pill = getOutcomePill(ball);
            return (
              <li
                key={ball.seq}
                className="flex items-start gap-2.5 px-3.5 py-2.5 hover:bg-kb-inset"
              >
                <span
                  className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums ${pill.className}`}
                >
                  {pill.label}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-kb-text">
                      {ball.over}.{ball.ball}{" "}
                      <span className="font-normal text-kb-muted">
                        &bull; #{ball.seq}
                      </span>
                    </span>
                    <span className="text-[11px] font-bold tabular-nums text-kb-accent-text">
                      {ball.scoreboard?.totalRuns}/{ball.scoreboard?.wickets} (
                      {ball.scoreboard?.overs})
                    </span>
                  </div>

                  <p className="mt-0.5 text-[13px] leading-snug text-kb-text">
                    {ball.commentary ||
                      ball.description ||
                      `${ball.batter}: ${ball.runs} run(s)`}
                  </p>

                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-kb-muted">
                    <span>
                      {ball.scoreboard?.battingTeam} &bull; Inn {ball.innings}
                      {!ball.isLegal && " • Extra"}
                    </span>
                    {ball.commentarySource === "ai" && (
                      <span className="rounded bg-[var(--kb-ai-soft)] px-1.5 py-0.5 font-semibold uppercase text-kb-ai-text">
                        {ball.commentaryProvider
                          ? `${ball.commentaryProvider.toUpperCase()} AI`
                          : "AI"}
                      </span>
                    )}
                    {ball.commentarySource === "reused" && (
                      <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-semibold uppercase text-cyan-700 dark:text-cyan-300">
                        Reused
                      </span>
                    )}
                    {ball.commentarySource === "fallback" && (
                      <span className="rounded bg-kb-surface-2 px-1.5 py-0.5 font-semibold uppercase text-kb-muted">
                        Fallback
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
