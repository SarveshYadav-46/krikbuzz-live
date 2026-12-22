export default function BattingTable({ match }) {
  const stats = match?.battingStats || [];

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-white">
            Batting Scorecard &mdash; {match?.battingTeam}
          </h2>
          <p className="text-xs text-slate-400">
            Live batter statistics for Innings {match?.innings}
          </p>
        </div>
        <span className="shrink-0 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300">
          {stats.length} players
        </span>
      </div>

      {stats.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-400">
          No batting statistics available yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-sm">
            <caption className="sr-only">
              Batting scorecard for {match?.battingTeam}, Innings {match?.innings}
            </caption>
            <thead>
              <tr className="border-b border-slate-800/80 bg-slate-950/50 text-xs uppercase tracking-wider text-slate-400">
                <th className="px-3 py-3 font-semibold sm:px-5">Batter</th>
                <th className="px-2 py-3 text-right font-semibold sm:px-3">R</th>
                <th className="px-2 py-3 text-right font-semibold sm:px-3">B</th>
                <th className="px-2 py-3 text-right font-semibold sm:px-3">4s</th>
                <th className="px-2 py-3 text-right font-semibold sm:px-3">6s</th>
                <th className="px-3 py-3 text-right font-semibold sm:px-5">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {stats.map((player) => {
                const isStriker = player.name === match?.striker && !player.isOut;
                const isNonStriker =
                  player.name === match?.nonStriker && !player.isOut;
                const isAtCrease = isStriker || isNonStriker;

                return (
                  <tr
                    key={player.name}
                    className={`transition ${
                      isStriker
                        ? "bg-emerald-500/10"
                        : isAtCrease
                        ? "bg-slate-800/40"
                        : "hover:bg-slate-800/30"
                    }`}
                  >
                    <td className="px-3 py-3 sm:px-5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-medium ${
                            isStriker
                              ? "text-emerald-300"
                              : player.isOut
                              ? "text-slate-400"
                              : "text-slate-100"
                          }`}
                        >
                          {player.name}
                          {isStriker ? "*" : ""}
                        </span>
                        {player.isOut && (
                          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-300">
                            out
                          </span>
                        )}
                        {isAtCrease && !player.isOut && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                            {isStriker ? "strike" : "batting"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-3 text-right font-bold tabular-nums text-white sm:px-3">
                      {player.runs}
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums text-slate-300 sm:px-3">
                      {player.balls}
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums text-slate-300 sm:px-3">
                      {player.fours}
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums text-slate-300 sm:px-3">
                      {player.sixes}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-300 sm:px-5">
                      {Number(player.strikeRate || 0).toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
