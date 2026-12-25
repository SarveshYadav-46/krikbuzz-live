import { ChevronDownIcon, ChevronUpIcon } from "./Icons";

export default function BowlingTable({
  stats = [],
  bowlingTeam,
  innings,
  currentBowler = null,
  isLiveInnings = false,
  summaryText = null,
  inningsLegalBalls = null,
  isExpanded = true,
  onToggleExpand = null,
}) {
  const rows = Array.isArray(stats) ? stats : [];
  const trackedLegalBalls = rows.reduce(
    (sum, bowler) => sum + (Number(bowler?.legalBalls) || 0),
    0
  );
  const isPartialLegacy =
    inningsLegalBalls !== null &&
    inningsLegalBalls > 0 &&
    trackedLegalBalls < inningsLegalBalls;
  const collapsible = typeof onToggleExpand === "function";
  const panelId = `bowling-scorecard-panel-inn-${innings}`;

  const headerContent = (
    <>
      <div className="min-w-0 text-left">
        <h2 className="text-sm font-bold text-kb-text">
          Full Bowling Scorecard &mdash; {bowlingTeam || "Bowling Team"}
        </h2>
        <p className="text-[11px] text-kb-muted">
          Innings {innings}
          {summaryText ? ` • ${summaryText}` : ""}
          {isLiveInnings ? " • T20 max 4 overs/bowler" : " • Completed innings"}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="rounded-md bg-kb-surface-2 px-2 py-0.5 text-[11px] font-semibold text-kb-muted">
          {rows.length} {rows.length === 1 ? "bowler" : "bowlers"}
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
    <section
      aria-label={`Bowling scorecard for ${bowlingTeam || "bowling team"}`}
      className="kb-card-shadow overflow-hidden rounded-[12px] border border-kb-border bg-kb-surface"
    >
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
      {rows.length === 0 ? (
        <div className="p-6 text-center text-xs text-kb-muted">
          {inningsLegalBalls !== null && inningsLegalBalls > 0
            ? "Bowling statistics were not tracked for this legacy innings (no dummy stats shown)."
            : "No bowling statistics recorded for this innings yet."}
        </div>
      ) : (
        <>
          {isPartialLegacy && (
            <div className="border-b border-amber-500/25 bg-[var(--kb-warning-soft)] px-3.5 py-2 text-[11px] font-medium text-kb-warning-text sm:px-4">
              Partial legacy innings: bowling tracking started mid-innings (
              {trackedLegalBalls} of {inningsLegalBalls} legal balls recorded).
              Historical deliveries are not fabricated.
            </div>
          )}
          <div className="overflow-x-auto">
          <table className="w-full min-w-[340px] text-left text-xs sm:text-[13px]">
            <caption className="sr-only">
              Bowling scorecard for {bowlingTeam}, Innings {innings}
            </caption>
            <thead>
              <tr className="border-b border-kb-border bg-kb-inset text-[10px] uppercase tracking-wider text-kb-muted">
                <th className="px-3 py-2 font-bold sm:px-4">Bowler</th>
                <th className="px-2 py-2 text-right font-bold" title="Overs">
                  O
                </th>
                <th className="px-2 py-2 text-right font-bold" title="Maidens">
                  M
                </th>
                <th className="px-2 py-2 text-right font-bold" title="Runs conceded">
                  R
                </th>
                <th className="px-2 py-2 text-right font-bold" title="Wickets">
                  W
                </th>
                <th
                  className="px-3 py-2 text-right font-bold sm:px-4"
                  title="Economy rate"
                >
                  ECON
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-kb-border-subtle">
              {rows.map((bowler) => {
                const isActive =
                  isLiveInnings &&
                  Boolean(currentBowler) &&
                  bowler.name === currentBowler;
                const extrasLabel =
                  bowler.wides > 0 || bowler.noBalls > 0
                    ? `${bowler.wides || 0}wd, ${bowler.noBalls || 0}nb`
                    : null;

                return (
                  <tr
                    key={bowler.name}
                    className={
                      isActive ? "bg-[var(--kb-accent-soft)]" : "hover:bg-kb-inset"
                    }
                  >
                    <td className="px-3 py-2 sm:px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-semibold ${
                            isActive ? "text-kb-accent-text" : "text-kb-text"
                          }`}
                        >
                          {bowler.name}
                          {isActive ? "*" : ""}
                        </span>
                        {isActive && (
                          <span className="rounded bg-kb-accent px-1.5 py-0.5 text-[9px] font-bold uppercase text-kb-accent-fg">
                            bowling
                          </span>
                        )}
                        {extrasLabel && (
                          <span className="hidden rounded bg-kb-surface-2 px-1.5 py-0.5 text-[9px] font-medium text-kb-muted sm:inline">
                            {extrasLabel}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right font-medium tabular-nums text-kb-text">
                      {bowler.overs || "0.0"}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-kb-muted">
                      {bowler.maidens ?? 0}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-kb-text">
                      {bowler.runsConceded ?? 0}
                    </td>
                    <td className="px-2 py-2 text-right font-bold tabular-nums text-kb-text">
                      {bowler.wickets ?? 0}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-kb-muted sm:px-4">
                      {Number(bowler.economy || 0).toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      )}
        </div>
      </div>
    </section>
  );
}
