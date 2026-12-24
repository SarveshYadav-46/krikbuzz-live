function RankBadge({ rank }) {
  if (rank === 1) {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-[11px] font-black text-slate-950">
        1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-300 text-[11px] font-black text-slate-900">
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-400 text-[11px] font-black text-slate-950">
        3
      </span>
    );
  }
  return <span className="text-xs font-semibold text-kb-muted">#{rank}</span>;
}

export default function Leaderboard({
  leaderboard = [],
  currentUserId = null,
  loading = false,
  error = null,
}) {
  return (
    <section className="kb-card-shadow overflow-hidden rounded-[12px] border border-kb-border bg-kb-surface">
      <div className="flex items-center justify-between gap-2 border-b border-kb-border px-3.5 py-2.5 sm:px-4">
        <div>
          <h2 className="text-sm font-bold text-kb-text">Live Leaderboard</h2>
          <p className="text-[11px] text-kb-muted">
            Ranked by total points &bull; Updates live
          </p>
        </div>
        <span className="rounded-md bg-kb-surface-2 px-2 py-0.5 text-[11px] font-semibold text-kb-muted">
          {leaderboard.length} players
        </span>
      </div>

      {loading && leaderboard.length === 0 ? (
        <div className="p-6 text-center text-xs text-kb-muted">
          Loading leaderboard...
        </div>
      ) : error && leaderboard.length === 0 ? (
        <div className="p-6 text-center text-xs text-kb-danger-text">{error}</div>
      ) : leaderboard.length === 0 ? (
        <div className="p-6 text-center text-xs text-kb-muted">
          No predictions yet. Submit your first over prediction to join the leaderboard!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-[13px]">
            <caption className="sr-only">
              Live prediction leaderboard ranked by total points
            </caption>
            <thead>
              <tr className="border-b border-kb-border bg-kb-inset text-[10px] uppercase tracking-wider text-kb-muted">
                <th className="w-12 px-3 py-2 font-bold sm:px-4">Rank</th>
                <th className="px-2 py-2 font-bold sm:px-3">Player</th>
                <th className="px-2 py-2 text-right font-bold">Preds</th>
                <th className="px-2 py-2 text-right font-bold">Exact</th>
                <th className="px-3 py-2 text-right font-bold sm:px-4">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-kb-border-subtle">
              {leaderboard.map((row) => {
                const isMe = currentUserId && row.userId === currentUserId;
                const isTopThree = row.rank <= 3;
                return (
                  <tr
                    key={row.userId}
                    className={
                      isMe
                        ? "bg-[var(--kb-accent-soft)]"
                        : isTopThree
                        ? "bg-amber-500/[0.04] hover:bg-kb-inset"
                        : "hover:bg-kb-inset"
                    }
                  >
                    <td className="px-3 py-2 tabular-nums sm:px-4">
                      <RankBadge rank={row.rank} />
                    </td>
                    <td className="max-w-[160px] px-2 py-2 sm:px-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`truncate font-semibold ${
                            isMe ? "text-kb-accent-text" : "text-kb-text"
                          }`}
                        >
                          {row.userName}
                        </span>
                        {isMe && (
                          <span className="shrink-0 rounded bg-kb-accent px-1.5 py-0.5 text-[9px] font-bold uppercase text-kb-accent-fg">
                            You
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-kb-muted">
                      {row.totalPredictions}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-kb-muted">
                      {row.correctPredictions}
                    </td>
                    <td className="px-3 py-2 text-right font-extrabold tabular-nums text-kb-accent-text sm:px-4">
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
