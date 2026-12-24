export default function CurrentBatters({ match, onOpenScorecard }) {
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
    </section>
  );
}
