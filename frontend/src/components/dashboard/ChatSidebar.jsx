import { useEffect } from "react";
import FanChat from "../FanChat";
import { CloseIcon } from "../Icons";

export default function ChatSidebar({
  open,
  onClose,
  chatProps,
}) {
  // Close drawer on Escape (especially useful on tablet/mobile)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        // Only auto-close overlay drawer on < 1200px so desktop users keep chat pinned
        if (window.innerWidth < 1200) {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const isOffline =
    chatProps.connectionStatus === "disconnected" ||
    chatProps.connectionStatus === "reconnecting";

  const headerNode = (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-kb-border bg-kb-surface px-3.5 py-2.5">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-kb-text">Live Fan Chat</h2>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
              isOffline
                ? "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                : "border-emerald-600/25 bg-emerald-500/12 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isOffline ? "bg-amber-500" : "bg-emerald-500"
              }`}
            />
            {isOffline ? "Offline" : "Live"}
          </span>
        </div>
        <p className="truncate text-[10px] text-kb-muted">
          5 msgs / 10s &bull; AI moderation active
        </p>
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="Close live chat"
        title="Close live chat"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-kb-border bg-kb-inset text-kb-muted hover:border-kb-accent hover:text-kb-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent"
      >
        <CloseIcon className="h-4 w-4" />
      </button>
    </div>
  );

  return (
    <>
      {/* Backdrop on mobile & tablet (< 1200px) */}
      <div
        className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px] desktop:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Desktop pinned right panel (>= 1200px) / Overlay drawer (< 1200px) */}
      <aside
        aria-label="Live fan chat panel"
        className="kb-theme-surface kb-drawer-shadow fixed inset-0 z-50 flex flex-col bg-kb-surface md:inset-y-0 md:left-auto md:right-0 md:w-[330px] md:border-l md:border-kb-border desktop:static desktop:inset-auto desktop:z-auto desktop:h-full desktop:w-[320px] desktop:min-h-0 desktop:shrink-0 desktop:shadow-none"
      >
        {headerNode}
        <FanChat {...chatProps} variant="sidebar" hideHeader />
      </aside>
    </>
  );
}
