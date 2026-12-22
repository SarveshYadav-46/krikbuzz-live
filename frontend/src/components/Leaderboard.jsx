export default function Leaderboard({
  leaderboard = [],
  currentUserId = null,
  loading = false,
  error = null,
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-lg">
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-white">Live Leaderboard</h2>
          <p className="text-xs text-slate-400">
            Ranked by total points &bull; Updates live
          </p>
        </div>
        <span className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300">
          {leaderboard.length} players
        </span>
      </div>

      {loading && leaderboard.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-400">
          Loading leaderboard...
        </div>
      ) : error && leaderboard.length === 0 ? (
        <div className="p-6 text-center text-sm text-rose-300">{error}</div>
      ) : leaderboard.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-400">
          No predictions yet. Submit your first over prediction to join the
          leaderboard!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[440px] text-left text-sm">
            <caption className="sr-only">
              Live prediction leaderboard ranked by total points
            </caption>
            <thead>
              <tr className="border-b border-slate-800/80 bg-slate-950/50 text-xs uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3 font-semibold">Rank</th>
                <th className="px-4 py-3 font-semibold">Player</th>
                <th className="px-3 py-3 text-right font-semibold">Preds</th>
                <th className="px-3 py-3 text-right font-semibold">Exact</th>
                <th className="px-4 py-3 text-right font-semibold">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {leaderboard.map((row) => {
                const isMe = currentUserId && row.userId === currentUserId;
                return (
                  <tr
                    key={row.userId}
                    className={`transition ${
                      isMe ? "bg-emerald-500/10" : "hover:bg-slate-800/30"
                    }`}
                  >
                    <td className="px-4 py-3 font-bold tabular-nums text-white">
                      {row.rank === 1 ? (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-xs font-extrabold text-slate-950">
                          1
                        </span>
                      ) : (
                        <span className="text-slate-300">#{row.rank}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-medium ${
                          isMe ? "text-emerald-300" : "text-slate-100"
                        }`}
                      >
                        {row.userName}
                      </span>
                      {isMe && (
                        <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                          You
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-300">
                      {row.totalPredictions}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-300">
                      {row.correctPredictions}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold tabular-nums text-emerald-400">
                      {row.totalPoints}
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
