import { useState } from "react";
import { SendIcon } from "./Icons";

const MAX_LENGTH = 300;

export default function ChatInput({
  sending,
  disabled,
  cooldownSeconds,
  sendFeedback,
  onSend,
  onClearFeedback,
  compact = false,
  value,
  onValueChange,
}) {
  const [internalText, setInternalText] = useState("");
  const isControlled = typeof value === "string" && typeof onValueChange === "function";
  const text = isControlled ? value : internalText;
  const setText = isControlled ? onValueChange : setInternalText;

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
    <form
      onSubmit={handleSubmit}
      className={`shrink-0 border-t border-kb-border bg-kb-inset ${
        compact ? "p-2.5" : "p-3.5"
      }`}
    >
      {sendFeedback && (
        <div
          role="alert"
          className={`mb-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
            sendFeedback.type === "moderation"
              ? "border-red-500/35 bg-[var(--kb-danger-soft)] text-kb-danger-text"
              : sendFeedback.type === "rate_limit"
              ? "border-amber-500/35 bg-[var(--kb-warning-soft)] text-kb-warning-text"
              : "border-red-500/30 bg-[var(--kb-danger-soft)] text-kb-danger-text"
          }`}
        >
          {sendFeedback.type === "moderation" && (
            <strong className="mr-1 uppercase tracking-wide">Blocked:</strong>
          )}
          {sendFeedback.type === "rate_limit" && (
            <strong className="mr-1 uppercase tracking-wide">Slow down:</strong>
          )}
          {sendFeedback.message}
          {sendFeedback.type === "rate_limit" && cooldownSeconds > 0 && (
            <span className="ml-1 font-bold tabular-nums">
              ({cooldownSeconds}s)
            </span>
          )}
        </div>
      )}

      <div className="flex items-end gap-2">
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
              ? `Wait ${cooldownSeconds}s...`
              : "Say something..."
          }
          aria-label="Chat message"
          className="max-h-24 min-h-[38px] flex-1 resize-none rounded-[10px] border border-kb-border bg-kb-surface px-3 py-2 text-[13px] text-kb-text placeholder-kb-subtle focus:border-kb-accent focus:outline-none focus:ring-1 focus:ring-kb-accent disabled:cursor-not-allowed disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={isLocked || isOverLimit || text.trim().length === 0}
          aria-label={
            sending
              ? "Sending message"
              : cooldownSeconds > 0
              ? `Wait ${cooldownSeconds} seconds`
              : "Send message"
          }
          title="Send message"
          className="inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-kb-accent px-3 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover disabled:cursor-not-allowed disabled:bg-kb-surface-2 disabled:text-kb-subtle"
        >
          {compact ? (
            cooldownSeconds > 0 ? (
              <span className="tabular-nums">{cooldownSeconds}s</span>
            ) : (
              <SendIcon className="h-4 w-4" />
            )
          ) : sending ? (
            "Sending..."
          ) : cooldownSeconds > 0 ? (
            `Wait ${cooldownSeconds}s`
          ) : (
            "Send"
          )}
        </button>
      </div>

      <div className="mt-1 flex items-center justify-between px-0.5 text-[10px]">
        <span className="text-kb-subtle">
          Enter to send &bull; Shift+Enter newline
        </span>
        <span
          className={`font-medium tabular-nums ${
            isOverLimit
              ? "text-kb-danger-text"
              : remaining <= 30
              ? "text-kb-warning-text"
              : "text-kb-subtle"
          }`}
        >
          {text.length}/{MAX_LENGTH}
        </span>
      </div>
    </form>
  );
}
