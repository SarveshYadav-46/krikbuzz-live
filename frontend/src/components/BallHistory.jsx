function getOutcomePill(ball) {
  if (ball.isWicket) {
    return {
      label: "W",
      className: "bg-rose-500/20 text-rose-300 border-rose-500/40",
    };
  }
  if (ball.extraType === "wide") {
    return {
      label: "Wd",
      className: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    };
  }
  if (ball.extraType === "no-ball") {
    return {
      label: "Nb",
      className: "bg-orange-500/20 text-orange-300 border-orange-500/40",
    };
  }
  if (ball.runs === 6) {
    return {
      label: "6",
      className: "bg-purple-500/20 text-purple-300 border-purple-500/40",
    };
  }
  if (ball.runs === 4) {
    return {
      label: "4",
      className: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    };
  }
  return {
    label: String(ball.runs),
    className: "bg-slate-800 text-slate-200 border-slate-700",
  };
}

export default function BallHistory({ balls = [] }) {
  const orderedBalls = [...balls].reverse();

  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-white">Ball-by-Ball History</h2>
          <p className="text-xs text-slate-400">
            Ordered newest first &bull; Seq tracked
          </p>
        </div>
        <span className="shrink-0 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300">
          {balls.length} balls
        </span>
      </div>

      {orderedBalls.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-400">
          No deliveries recorded yet. New balls appear every 3 seconds.
        </div>
      ) : (
        <ul className="max-h-[540px] divide-y divide-slate-800/60 overflow-y-auto">
          {orderedBalls.map((ball) => {
            const pill = getOutcomePill(ball);
            return (
              <li
                key={ball.seq}
                className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-slate-800/30"
              >
                <span
                  className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums ${pill.className}`}
                >
                  {pill.label}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">
                      {ball.over}.{ball.ball}{" "}
                      <span className="font-normal text-slate-400">
                        &bull; Seq #{ball.seq}
                      </span>
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-emerald-300">
                      {ball.scoreboard?.totalRuns}/{ball.scoreboard?.wickets} (
                      {ball.scoreboard?.overs})
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-100">
                    {ball.commentary ||
                      ball.description ||
                      `${ball.batter}: ${ball.runs} run(s)`}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <span>
                      {ball.scoreboard?.battingTeam} &bull; Inn {ball.innings}
                      {!ball.isLegal && " • Extra (not a legal delivery)"}
                    </span>
                    {ball.commentarySource === "ai" && (
                      <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-300">
                        {ball.commentaryProvider
                          ? `${ball.commentaryProvider.toUpperCase()} AI`
                          : "AI Commentary"}
                      </span>
                    )}
                    {ball.commentarySource === "reused" && (
                      <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-cyan-300">
                        Reused Commentary
                      </span>
                    )}
                    {ball.commentarySource === "fallback" && (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-400">
                        Fallback Commentary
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
