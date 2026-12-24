import { useState } from "react";
import TeamFlag from "./TeamFlag";
import { SparklesIcon } from "./Icons";

export default function InningsSummaryCard({ summaries = [], showEmptyState = false }) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (!summaries || summaries.length === 0) {
    if (!showEmptyState) return null;
    return (
      <section
        aria-label="AI Innings Summary"
        className="kb-card-shadow rounded-[12px] border border-kb-border bg-kb-surface p-8 text-center"
      >
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--kb-ai-soft)] text-kb-ai-text">
          <SparklesIcon className="h-5 w-5" />
        </span>
        <h2 className="mt-3 text-sm font-bold text-kb-text">
          No Innings Summaries Yet
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-kb-muted">
          AI-generated innings summaries appear automatically once an innings
          completes. Keep watching the live stream or ask the AI assistant for a
          current overview.
        </p>
      </section>
    );
  }

  const safeIndex = Math.min(selectedIndex, summaries.length - 1);
  const active = summaries[safeIndex];
  const stats = active.stats || {};

  return (
    <section
      aria-label="Innings summary"
      className="kb-card-shadow animate-fade-in overflow-hidden rounded-[12px] border border-indigo-500/30 bg-kb-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-kb-border bg-[var(--kb-ai-soft)] px-3.5 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <TeamFlag team={active.battingTeam} className="h-4 w-6" />
          <h2 className="text-sm font-bold text-kb-text">
            Innings {active.innings} Summary &mdash; {active.battingTeam}
          </h2>
          <span className="rounded-md border border-kb-border bg-kb-surface px-2 py-0.5 text-[11px] font-bold tabular-nums text-kb-accent-text">
            {stats.totalRuns}/{stats.wickets} ({stats.overs} ov)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {summaries.length > 1 && (
            <div
              className="flex flex-wrap items-center gap-1"
              role="group"
              aria-label="Select innings summary"
            >
              {summaries.slice(0, 6).map((item, idx) => (
                <button
                  key={item.inningsId}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  aria-pressed={idx === safeIndex}
                  aria-label={`Cycle ${item.cycleNumber ?? "?"} Innings ${item.innings} (${item.battingTeam})`}
                  title={item.inningsId}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-ai ${
                    idx === safeIndex
                      ? "bg-kb-ai text-kb-ai-fg"
                      : "border border-kb-border bg-kb-surface text-kb-muted hover:text-kb-text"
                  }`}
                >
                  {item.cycleNumber
                    ? `C${item.cycleNumber}·I${item.innings}`
                    : `Inn ${item.innings}`}
                </button>
              ))}
            </div>
          )}
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
              active.summarySource === "ai"
                ? "border border-indigo-500/35 bg-kb-surface text-kb-ai-text"
                : "border border-kb-border bg-kb-surface text-kb-muted"
            }`}
          >
            {active.summarySource === "ai" ? "AI Summary" : "Factual Summary"}
          </span>
        </div>
      </div>

      {/* Verified backend stat strip */}
      <dl className="grid grid-cols-2 gap-3 border-b border-kb-border bg-kb-inset px-3.5 py-2.5 text-xs sm:grid-cols-5 sm:px-4">
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
            Run Rate
          </dt>
          <dd className="mt-0.5 font-bold tabular-nums text-kb-accent-text">
            {Number(stats.runRate || 0).toFixed(2)}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
            Top Scorer
          </dt>
          <dd className="mt-0.5 truncate font-semibold text-kb-text">
            {stats.topScorer?.name
              ? `${stats.topScorer.name} (${stats.topScorer.runs})`
              : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
            4s / 6s
          </dt>
          <dd className="mt-0.5 font-bold tabular-nums text-kb-text">
            {stats.fours ?? 0} / {stats.sixes ?? 0}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
            Extras
          </dt>
          <dd className="mt-0.5 font-bold tabular-nums text-kb-warning-text">
            {stats.extrasRuns ?? 0} ({stats.wides ?? 0}w, {stats.noBalls ?? 0}nb)
          </dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
            Innings ID
          </dt>
          <dd className="mt-0.5 truncate font-mono text-[11px] text-kb-muted">
            {active.inningsId}
          </dd>
        </div>
      </dl>

      <ul className="space-y-2 p-3.5 sm:p-4">
        {(active.highlights || []).map((line, index) => (
          <li
            key={index}
            className="flex items-start gap-2.5 text-[13px] leading-relaxed text-kb-text"
          >
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--kb-ai-soft)] text-[10px] font-bold text-kb-ai-text">
              {index + 1}
            </span>
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
