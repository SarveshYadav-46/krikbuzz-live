import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ChatMessage from "./ChatMessage";
import ChatInput from "./ChatInput";

const NEAR_BOTTOM_THRESHOLD_PX = 80;

export default function FanChat({
  messages = [],
  currentUser = null,
  isAuthenticated = false,
  loading = false,
  loadingOlder = false,
  sending = false,
  error = null,
  sendFeedback = null,
  hasMore = false,
  cooldownSeconds = 0,
  connectionStatus = "connected",
  onSend,
  onLoadOlder,
  onClearFeedback,
  onRetry,
  variant = "card",
  hideHeader = false,
  draft,
  onDraftChange,
}) {
  const scrollContainerRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const prevCountRef = useRef(0);
  const [hasUnseenBelow, setHasUnseenBelow] = useState(false);

  const isSidebar = variant === "sidebar";
  const isOffline =
    connectionStatus === "disconnected" || connectionStatus === "reconnecting";

  const scrollToBottom = (behavior = "auto") => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setHasUnseenBelow(false);
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= NEAR_BOTTOM_THRESHOLD_PX;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setHasUnseenBelow(false);
    }
  };

  useEffect(() => {
    const prevCount = prevCountRef.current;
    prevCountRef.current = messages.length;

    if (messages.length === 0) return;

    // Initial load or panel re-open -> jump cleanly to bottom
    if (prevCount === 0) {
      scrollToBottom("auto");
      return;
    }

    if (messages.length > prevCount) {
      const latest = messages[messages.length - 1];
      const isOwnLatest =
        currentUser?.userId && latest?.userId === currentUser.userId;

      if (isNearBottomRef.current || isOwnLatest) {
        scrollToBottom("smooth");
      } else {
        setHasUnseenBelow(true);
      }
    }
  }, [currentUser?.userId, messages]);

  return (
    <section
      className={
        isSidebar
          ? "flex min-h-0 flex-1 flex-col bg-kb-surface"
          : "kb-card-shadow flex flex-col overflow-hidden rounded-[12px] border border-kb-border bg-kb-surface"
      }
    >
      {/* Header (omitted when ChatSidebar renders its own header with close button) */}
      {!hideHeader && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-kb-border px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-kb-text">Live Fan Chat</h2>
            <p className="text-[11px] text-kb-muted">
              5 messages / 10s &bull; AI contextual moderation active
            </p>
          </div>

          <div className="flex items-center gap-2">
            {currentUser && (
              <span className="rounded-md bg-kb-surface-2 px-2 py-0.5 text-[11px] font-medium text-kb-text">
                {currentUser.userName}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                isOffline
                  ? "border-amber-500/35 bg-[var(--kb-warning-soft)] text-kb-warning-text"
                  : "border-emerald-600/25 bg-[var(--kb-accent-soft)] text-kb-accent-text"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isOffline ? "bg-kb-warning" : "bg-kb-accent"
                }`}
              />
              {isOffline ? "Offline" : "Live"}
            </span>
          </div>
        </div>
      )}

      {/* Offline warning */}
      {isOffline && (
        <div className="shrink-0 border-b border-amber-500/25 bg-[var(--kb-warning-soft)] px-3 py-1.5 text-[11px] font-medium text-kb-warning-text">
          Chat connection paused. Messages sync automatically on reconnect.
        </div>
      )}

      {/* Messages area */}
      <div className={`relative flex min-h-0 flex-col ${isSidebar ? "flex-1" : ""}`}>
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className={`space-y-2.5 overflow-y-auto px-3 py-3 ${
            isSidebar ? "min-h-0 flex-1" : "h-[360px]"
          }`}
        >
          {hasMore && (
            <div className="text-center">
              <button
                type="button"
                disabled={loadingOlder}
                onClick={onLoadOlder}
                className="rounded-lg border border-kb-border bg-kb-inset px-3 py-1 text-[11px] font-semibold text-kb-muted hover:border-kb-accent hover:text-kb-text disabled:opacity-50"
              >
                {loadingOlder ? "Loading..." : "Load older messages"}
              </button>
            </div>
          )}

          {loading && messages.length === 0 && (
            <div className="flex h-full items-center justify-center text-xs text-kb-muted">
              Loading fan chat...
            </div>
          )}

          {!loading && error && messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="text-xs text-kb-danger-text">{error}</p>
              {onRetry && (
                <button
                  type="button"
                  onClick={() => onRetry({ silent: false })}
                  className="rounded-lg border border-kb-border bg-kb-inset px-3 py-1.5 text-xs font-semibold text-kb-text hover:border-kb-accent"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {!loading && !error && messages.length === 0 && (
            <div className="flex h-full items-center justify-center px-4 text-center text-xs text-kb-muted">
              No messages yet. Be the first to cheer the match!
            </div>
          )}

          {messages.map((msg) => (
            <ChatMessage
              key={msg.messageId}
              message={msg}
              isOwn={Boolean(currentUser?.userId && msg.userId === currentUser.userId)}
            />
          ))}
        </div>

        {hasUnseenBelow && (
          <button
            type="button"
            onClick={() => scrollToBottom("smooth")}
            className="kb-drawer-shadow absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full border border-kb-accent/40 bg-kb-surface px-3 py-1 text-[11px] font-bold text-kb-accent-text hover:bg-kb-surface-2"
          >
            New messages &darr;
          </button>
        )}
      </div>

      {/* Fixed bottom input area */}
      {isAuthenticated ? (
        <ChatInput
          sending={sending}
          disabled={isOffline}
          cooldownSeconds={cooldownSeconds}
          sendFeedback={sendFeedback}
          onSend={onSend}
          onClearFeedback={onClearFeedback}
          compact={isSidebar}
          value={draft}
          onValueChange={onDraftChange}
        />
      ) : (
        <div className="shrink-0 border-t border-kb-border bg-kb-inset px-3 py-2.5 text-xs text-kb-muted">
          <p className="mb-2 text-[11px]">
            Sign in to join the live fan chat.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/login"
              state={{ from: "/live" }}
              className="inline-flex h-8 items-center justify-center rounded-lg bg-kb-accent px-3 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              state={{ from: "/live" }}
              className="inline-flex h-8 items-center justify-center rounded-lg border border-kb-border bg-kb-surface px-3 text-xs font-semibold text-kb-text hover:border-kb-accent"
            >
              Register
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
