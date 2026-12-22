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
}) {
  const scrollContainerRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const prevCountRef = useRef(0);
  const [hasUnseenBelow, setHasUnseenBelow] = useState(false);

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

    // Initial load -> jump cleanly to bottom
    if (prevCount === 0) {
      scrollToBottom("auto");
      return;
    }

    if (messages.length > prevCount) {
      const latest = messages[messages.length - 1];
      const isOwnLatest =
        currentUser?.userId && latest?.userId === currentUser.userId;

      // Scroll automatically only if user is already at bottom OR just sent their own message
      if (isNearBottomRef.current || isOwnLatest) {
        scrollToBottom("smooth");
      } else {
        setHasUnseenBelow(true);
      }
    }
  }, [currentUser?.userId, messages]);

  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-lg">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-white">Live Fan Chat</h2>
          <p className="text-xs text-slate-400">
            5 messages / 10s &bull; AI contextual moderation active
          </p>
        </div>

        <div className="flex items-center gap-2">
          {currentUser && (
            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
              {currentUser.userName}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
              isOffline
                ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isOffline ? "bg-amber-400" : "bg-emerald-400"
              }`}
            />
            {isOffline ? "Offline" : "Live"}
          </span>
        </div>
      </div>

      {/* Offline warning */}
      {isOffline && (
        <div className="border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          Chat connection lost. Recent messages will sync automatically when
          reconnected.
        </div>
      )}

      {/* Messages area */}
      <div className="relative">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="h-[360px] space-y-3 overflow-y-auto px-4 py-4 sm:px-5"
        >
          {hasMore && (
            <div className="text-center">
              <button
                type="button"
                disabled={loadingOlder}
                onClick={onLoadOlder}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
              >
                {loadingOlder ? "Loading..." : "Load older messages"}
              </button>
            </div>
          )}

          {loading && messages.length === 0 && (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              Loading fan chat...
            </div>
          )}

          {!loading && error && messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-rose-300">{error}</p>
              {onRetry && (
                <button
                  type="button"
                  onClick={() => onRetry({ silent: false })}
                  className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {!loading && !error && messages.length === 0 && (
            <div className="flex h-full items-center justify-center text-center text-sm text-slate-400">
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
            className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-emerald-500/40 bg-slate-900/95 px-3.5 py-1 text-xs font-semibold text-emerald-300 shadow-lg transition hover:bg-slate-800"
          >
            New messages &darr;
          </button>
        )}
      </div>

      {/* Input area */}
      {isAuthenticated ? (
        <ChatInput
          sending={sending}
          disabled={isOffline}
          cooldownSeconds={cooldownSeconds}
          sendFeedback={sendFeedback}
          onSend={onSend}
          onClearFeedback={onClearFeedback}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-950/70 px-5 py-4 text-xs text-slate-300">
          <span>Sign in to send messages in the live fan chat.</span>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              state={{ from: "/live" }}
              className="rounded-lg bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              state={{ from: "/live" }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-1.5 font-semibold text-slate-200 hover:border-slate-500"
            >
              Register
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
