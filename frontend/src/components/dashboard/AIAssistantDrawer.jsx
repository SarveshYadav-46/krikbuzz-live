import { useEffect } from "react";
import AskMatch from "../AskMatch";
import { CloseIcon, SparklesIcon } from "../Icons";

export default function AIAssistantDrawer({
  open,
  onOpen,
  onClose,
  chatOpen,
  askProps,
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  return (
    <>
      {/* Floating Ask AI button — positioned cleanly above bottom nav on mobile,
          and shifted left on desktop when right chat sidebar is open so it never blocks chat input */}
      {!open && (
        <button
          type="button"
          onClick={onOpen}
          aria-label="Open AI Match Assistant"
          title="Ask AI Match Assistant"
          className={`kb-drawer-shadow fixed bottom-[70px] right-4 z-30 inline-flex h-11 items-center gap-2 rounded-full border border-indigo-400/40 bg-kb-ai px-4 text-xs font-bold text-kb-ai-fg hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-ai md:bottom-5 ${
            chatOpen ? "desktop:right-[336px]" : "desktop:right-5"
          }`}
        >
          <SparklesIcon className="h-4 w-4 shrink-0" />
          <span>Ask AI</span>
        </button>
      )}

      {open && (
        <>
          <div
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]"
            onClick={onClose}
            aria-hidden="true"
          />

          <aside
            role="dialog"
            aria-modal="true"
            aria-label="AI Match Assistant"
            className="kb-drawer-shadow animate-slide-in-right fixed inset-x-0 bottom-0 z-[60] flex max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl border border-kb-border bg-kb-surface sm:inset-x-auto sm:bottom-0 sm:right-0 sm:top-0 sm:max-h-none sm:w-[400px] sm:rounded-none sm:rounded-l-2xl"
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-kb-border bg-kb-surface px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--kb-ai-soft)] text-kb-ai-text">
                  <SparklesIcon className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-kb-text">
                    AI Match Assistant
                  </h2>
                  <p className="text-[11px] text-kb-muted">
                    Grounded in live MongoDB match stats
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close AI Match Assistant"
                title="Close"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-kb-border bg-kb-inset text-kb-muted hover:border-kb-accent hover:text-kb-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-accent"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable assistant body */}
            <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-4">
              <AskMatch {...askProps} variant="drawer" />
            </div>
          </aside>
        </>
      )}
    </>
  );
}
