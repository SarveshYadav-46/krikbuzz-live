import { useState } from "react";
import TeamFlag from "./TeamFlag";

export default function InningsSummaryCard({ summaries = [] }) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (!summaries || summaries.length === 0) return null;

  const safeIndex = Math.min(selectedIndex, summaries.length - 1);
  const active = summaries[safeIndex];
  const stats = active.stats || {};

  return (
    <section
      aria-label="Innings summary"
      className="animate-fade-in overflow-hidden rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-slate-900 via-indigo-950/25 to-slate-950 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-500/20 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <TeamFlag team={active.battingTeam} className="h-4 w-6" />
          <h2 className="text-sm font-bold text-white sm:text-base">
            Innings {active.innings} Summary &mdash; {active.battingTeam}
          </h2>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-300">
            {stats.totalRuns}/{stats.wickets} ({stats.overs} ov)
          </span>
        </div>

        <div className="flex items-center gap-2">
          {summaries.length > 1 && (
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Select innings summary">
              {summaries.slice(0, 4).map((item, idx) => (
                <button
                  key={item.inningsId}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  aria-pressed={idx === safeIndex}
                  aria-label={`Cycle ${item.cycleNumber ?? "?"} Innings ${item.innings} (${item.battingTeam})`}
                  title={item.inningsId}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${
                    idx === safeIndex
                      ? "bg-indigo-500 text-white"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {item.cycleNumber ? `C${item.cycleNumber}·I${item.innings}` : `Inn ${item.innings}`}
                </button>
              ))}
            </div>
          )}
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
              active.summarySource === "ai"
                ? "border border-indigo-500/30 bg-indigo-500/15 text-indigo-200"
                : "border border-slate-700 bg-slate-800 text-slate-300"
            }`}
          >
            {active.summarySource === "ai" ? "AI Summary" : "Factual Summary"}
          </span>
        </div>
      </div>

      {/* Verified backend stat strip */}
      <dl className="grid grid-cols-2 gap-3 border-b border-indigo-500/15 bg-slate-950/40 px-5 py-3 text-xs sm:grid-cols-5">
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Run Rate
          </dt>
          <dd className="mt-0.5 font-bold tabular-nums text-emerald-300">
            {Number(stats.runRate || 0).toFixed(2)}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Top Scorer
          </dt>
          <dd className="mt-0.5 truncate font-semibold text-white">
            {stats.topScorer?.name
              ? `${stats.topScorer.name} (${stats.topScorer.runs})`
              : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Fours / Sixes
          </dt>
          <dd className="mt-0.5 font-bold tabular-nums text-white">
            {stats.fours ?? 0} / {stats.sixes ?? 0}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Extras
          </dt>
          <dd className="mt-0.5 font-bold tabular-nums text-amber-200">
            {stats.extrasRuns ?? 0} ({stats.wides ?? 0}w, {stats.noBalls ?? 0}nb)
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Innings ID
          </dt>
          <dd className="mt-0.5 truncate font-mono text-[11px] text-slate-300">
            {active.inningsId}
          </dd>
        </div>
      </dl>

      <ul className="space-y-2.5 p-5">
        {(active.highlights || []).map((line, index) => (
          <li
            key={index}
            className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-200"
          >
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/25 text-[11px] font-bold text-indigo-200">
              {index + 1}
            </span>
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
