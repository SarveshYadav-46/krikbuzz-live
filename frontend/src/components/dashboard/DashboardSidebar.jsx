import {
  ActivityIcon,
  HistoryIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SparklesIcon,
  TableIcon,
  TargetIcon,
  TrophyIcon,
} from "../Icons";

export const DASHBOARD_SECTIONS = [
  { id: "live", label: "Live Match", shortLabel: "Live", Icon: ActivityIcon },
  { id: "scorecard", label: "Full Scorecard", shortLabel: "Score", Icon: TableIcon },
  { id: "predictions", label: "Over Predictions", shortLabel: "Predict", Icon: TargetIcon },
  { id: "leaderboard", label: "Leaderboard", shortLabel: "Rank", Icon: TrophyIcon },
  { id: "history", label: "Prediction History", shortLabel: "History", Icon: HistoryIcon },
  { id: "summary", label: "AI Innings Summary", shortLabel: "AI Sum", Icon: SparklesIcon },
];

export default function DashboardSidebar({
  activeSection,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  hasSummaries = false,
}) {
  return (
    <aside
      aria-label="Dashboard sections"
      className={`kb-theme-surface hidden shrink-0 flex-col border-r border-kb-border bg-kb-surface transition-[width] duration-200 md:flex ${
        collapsed ? "w-16" : "w-16 desktop:w-[200px]"
      }`}
    >
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
        {DASHBOARD_SECTIONS.map(({ id, label, Icon }) => {
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectSection(id)}
              aria-current={isActive ? "page" : undefined}
              title={label}
              className={`group relative flex h-10 w-full items-center rounded-[10px] text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent ${
                collapsed
                  ? "justify-center px-0"
                  : "justify-center px-0 desktop:justify-start desktop:gap-2.5 desktop:px-3"
              } ${
                isActive
                  ? "bg-[var(--kb-accent-soft)] text-kb-accent-text"
                  : "text-kb-muted hover:bg-kb-surface-2 hover:text-kb-text"
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-kb-accent"
                />
              )}
              <Icon className="h-[18px] w-[18px] shrink-0" />
              {!collapsed && (
                <span className="hidden truncate desktop:inline">{label}</span>
              )}
              {id === "summary" && hasSummaries && (
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full bg-kb-ai ${
                    collapsed
                      ? "absolute right-2.5 top-2.5"
                      : "absolute right-2.5 top-2.5 desktop:static desktop:ml-auto"
                  }`}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Expand / Collapse toggle (desktop only — tablet stays compact icon rail) */}
      <div className="hidden border-t border-kb-border p-2 desktop:block">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={`flex h-9 w-full items-center rounded-[10px] text-xs font-semibold text-kb-muted hover:bg-kb-surface-2 hover:text-kb-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent ${
            collapsed ? "justify-center" : "gap-2 px-3"
          }`}
        >
          {collapsed ? (
            <PanelLeftOpenIcon className="h-4 w-4 shrink-0" />
          ) : (
            <>
              <PanelLeftCloseIcon className="h-4 w-4 shrink-0" />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
