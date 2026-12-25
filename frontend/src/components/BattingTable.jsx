import { ChevronDownIcon, ChevronUpIcon } from "./Icons";

export default function BattingTable({
  match,
  statsOverride = null,
  teamOverride = null,
  inningsOverride = null,
  scoreSummaryOverride = null,
  isLiveInnings = true,
  isExpanded = true,
  onToggleExpand = null,
}) {
  const stats = statsOverride ?? match?.battingStats ?? [];
  const teamName = teamOverride ?? match?.battingTeam;
  const inningsNumber = inningsOverride ?? match?.innings;
  const summaryText =
    scoreSummaryOverride ??
    `${match?.totalRuns ?? 0}/${match?.wickets ?? 0} (${match?.overs ?? "0.0"} ov)`;
  const collapsible = typeof onToggleExpand === "function";
  const panelId = `batting-scorecard-panel-inn-${inningsNumber}`;

  const headerContent = (
    <>
      <div className="min-w-0 text-left">
        <h2 className="text-sm font-bold text-kb-text">
          Full Batting Scorecard &mdash; {teamName}
        </h2>
        <p className="text-[11px] text-kb-muted">
          Innings {inningsNumber} &bull; {summaryText}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="rounded-md bg-kb-surface-2 px-2 py-0.5 text-[11px] font-semibold text-kb-muted">
          {stats.length} batters
        </span>
        {collapsible && (
          <span
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-kb-muted transition-colors group-hover:text-kb-text"
            aria-hidden="true"
          >
            {isExpanded ? (
              <ChevronUpIcon className="h-4 w-4" />
            ) : (
              <ChevronDownIcon className="h-4 w-4" />
            )}
          </span>
        )}
      </div>
    </>
  );

  return (
    <section className="kb-card-shadow overflow-hidden rounded-[12px] border border-kb-border bg-kb-surface">
      {collapsible ? (
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={isExpanded}
          aria-controls={panelId}
          className="group flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-kb-surface-2/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kb-accent sm:px-4"
        >
          {headerContent}
        </button>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4">
          {headerContent}
        </div>
      )}

      <div
        id={panelId}
        aria-hidden={!isExpanded}
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${
          isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className={`overflow-hidden ${isExpanded ? "border-t border-kb-border" : ""}`}>
      {stats.length === 0 ? (
        <div className="p-6 text-center text-xs text-kb-muted">
          No batting statistics available for this innings yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[340px] text-left text-xs sm:text-[13px]">
            <caption className="sr-only">
              Batting scorecard for {teamName}, Innings {inningsNumber}
            </caption>
            <thead>
              <tr className="border-b border-kb-border bg-kb-inset text-[10px] uppercase tracking-wider text-kb-muted">
                <th className="px-3 py-2 font-bold sm:px-4">Batter</th>
                <th className="px-2 py-2 text-right font-bold">R</th>
                <th className="px-2 py-2 text-right font-bold">B</th>
                <th className="px-2 py-2 text-right font-bold">4s</th>
                <th className="px-2 py-2 text-right font-bold">6s</th>
                <th className="px-3 py-2 text-right font-bold sm:px-4">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-kb-border-subtle">
              {stats.map((player) => {
                const isStriker =
                  isLiveInnings && player.name === match?.striker && !player.isOut;
                const isNonStriker =
                  isLiveInnings && player.name === match?.nonStriker && !player.isOut;
                const isAtCrease = isStriker || isNonStriker;
                const isYetToBat = !player.isOut && !isAtCrease && player.balls === 0;

                return (
                  <tr
                    key={player.name}
                    className={
                      isStriker
                        ? "bg-[var(--kb-accent-soft)]"
                        : isAtCrease
                        ? "bg-kb-inset"
                        : "hover:bg-kb-inset"
                    }
                  >
                    <td className="px-3 py-2 sm:px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-semibold ${
                            isStriker
                              ? "text-kb-accent-text"
                              : player.isOut || isYetToBat
                              ? "text-kb-muted"
                              : "text-kb-text"
                          }`}
                        >
                          {player.name}
                          {isStriker ? "*" : ""}
                        </span>
                        {player.isOut && (
                          <span className="rounded bg-red-500/12 px-1.5 py-0.5 text-[9px] font-bold uppercase text-kb-danger-text">
                            out
                          </span>
                        )}
                        {isAtCrease && !player.isOut && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              isStriker
                                ? "bg-kb-accent text-kb-accent-fg"
                                : "bg-kb-surface-2 text-kb-text"
                            }`}
                          >
                            {isStriker ? "strike" : "non-strike"}
                          </span>
                        )}
                        {isYetToBat && (
                          <span className="rounded bg-kb-surface-2 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-kb-muted">
                            yet to bat
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right font-bold tabular-nums text-kb-text">
                      {isYetToBat ? "—" : player.runs}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-kb-muted">
                      {isYetToBat ? "—" : player.balls}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-kb-muted">
                      {isYetToBat ? "—" : player.fours}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-kb-muted">
                      {isYetToBat ? "—" : player.sixes}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-kb-muted sm:px-4">
                      {isYetToBat ? "—" : Number(player.strikeRate || 0).toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
        </div>
      </div>
    </section>
  );
}
