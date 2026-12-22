import { useState } from "react";

const MAX_LENGTH = 300;

export default function ChatInput({
  sending,
  disabled,
  cooldownSeconds,
  sendFeedback,
  onSend,
  onClearFeedback,
}) {
  const [text, setText] = useState("");
  const remaining = MAX_LENGTH - text.length;
  const isOverLimit = remaining < 0;
  const isLocked = sending || disabled || cooldownSeconds > 0;

  const triggerSend = async () => {
    if (isLocked || isOverLimit || text.trim().length === 0) return;

    const payload = text;
    const result = await onSend(payload);
    if (result?.ok) {
      setText("");
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    void triggerSend();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void triggerSend();
    }
  };

  const handleChange = (e) => {
    setText(e.target.value);
    if (sendFeedback && onClearFeedback) {
      onClearFeedback();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="border-t border-slate-800 bg-slate-950/60 p-4">
      {sendFeedback && (
        <div
          role="alert"
          className={`mb-3 rounded-xl border px-3.5 py-2 text-xs font-medium ${
            sendFeedback.type === "moderation"
              ? "border-rose-500/35 bg-rose-500/15 text-rose-200"
              : sendFeedback.type === "rate_limit"
              ? "border-amber-500/35 bg-amber-500/15 text-amber-200"
              : "border-rose-500/25 bg-rose-500/10 text-rose-200"
          }`}
        >
          {sendFeedback.type === "moderation" && (
            <strong className="mr-1.5 uppercase tracking-wide">Blocked:</strong>
          )}
          {sendFeedback.type === "rate_limit" && (
            <strong className="mr-1.5 uppercase tracking-wide">
              Slow down:
            </strong>
          )}
          {sendFeedback.message}
          {sendFeedback.type === "rate_limit" && cooldownSeconds > 0 && (
            <span className="ml-1.5 tabular-nums font-bold">
              ({cooldownSeconds}s)
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <textarea
            rows={1}
            value={text}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            disabled={disabled || cooldownSeconds > 0}
            placeholder={
              disabled
                ? "Chat paused while disconnected..."
                : cooldownSeconds > 0
                ? `Wait ${cooldownSeconds}s before sending again...`
                : "Cheer the shot! Press Enter to send..."
            }
            aria-label="Chat message"
            className="w-full resize-none rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 transition focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
          />
          <div className="mt-1 flex items-center justify-between px-1 text-[11px]">
            <span className="text-slate-400">
              Enter to send &bull; Shift+Enter newline
            </span>
            <span
              className={`tabular-nums font-medium ${
                isOverLimit
                  ? "text-rose-400"
                  : remaining <= 30
                  ? "text-amber-300"
                  : "text-slate-400"
              }`}
            >
              {text.length}/{MAX_LENGTH}
            </span>
          </div>
        </div>

        <button
          type="submit"
          disabled={isLocked || isOverLimit || text.trim().length === 0}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 px-5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 sm:mb-5"
        >
          {sending
            ? "Sending..."
            : cooldownSeconds > 0
            ? `Wait ${cooldownSeconds}s`
            : "Send"}
        </button>
      </div>
    </form>
  );
}
