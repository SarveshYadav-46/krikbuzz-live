import { DASHBOARD_SECTIONS } from "./DashboardSidebar";

export default function MobileNavigation({
  activeSection,
  onSelectSection,
  hasSummaries = false,
}) {
  return (
    <nav
      aria-label="Mobile dashboard navigation"
      className="kb-theme-surface z-30 grid shrink-0 grid-cols-6 border-t border-kb-border bg-kb-surface px-1 py-1 md:hidden"
    >
      {DASHBOARD_SECTIONS.map(({ id, shortLabel, label, Icon }) => {
        const isActive = activeSection === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelectSection(id)}
            aria-current={isActive ? "page" : undefined}
            aria-label={label}
            className={`relative flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 text-[10px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent ${
              isActive
                ? "bg-[var(--kb-accent-soft)] text-kb-accent-text"
                : "text-kb-muted"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="max-w-full truncate leading-tight">{shortLabel}</span>
            {id === "summary" && hasSummaries && (
              <span
                className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-kb-ai"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}
