import { useTheme } from "../hooks/useTheme";
import { MoonIcon, SunIcon } from "./Icons";

export default function ThemeToggle({ className = "", compact = false }) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? "Switch to Day Mode" : "Switch to Night Mode";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-kb-border bg-kb-surface text-kb-muted hover:border-kb-accent hover:text-kb-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent ${
        compact ? "h-8 w-8" : "h-9 gap-1.5 px-2.5 text-xs font-semibold"
      } ${className}`}
    >
      {isDark ? (
        <>
          <SunIcon className="h-4 w-4 text-amber-400" />
          {!compact && <span className="hidden sm:inline">Day</span>}
        </>
      ) : (
        <>
          <MoonIcon className="h-4 w-4 text-indigo-600" />
          {!compact && <span className="hidden sm:inline">Night</span>}
        </>
      )}
    </button>
  );
}
