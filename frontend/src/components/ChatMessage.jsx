function formatTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function ChatMessage({ message, isOwn }) {
  return (
    <div className={`flex flex-col ${isOwn ? "items-end" : "items-start"}`}>
      <div
        className={`max-w-[88%] rounded-xl border px-3 py-2 ${
          isOwn
            ? "rounded-br-sm border-kb-accent/30 bg-[var(--kb-accent-soft)] text-kb-text"
            : "rounded-bl-sm border-kb-border bg-kb-inset text-kb-text"
        }`}
      >
        <div className="mb-0.5 flex items-center gap-2 text-[10px]">
          <span
            className={`font-bold ${
              isOwn ? "text-kb-accent-text" : "text-kb-info-text"
            }`}
          >
            {isOwn ? `${message.userName} (You)` : message.userName}
          </span>
          <span className="tabular-nums text-kb-subtle">
            {formatTime(message.createdAt)}
          </span>
        </div>

        {/* Rendered strictly as safe plain text (React escapes HTML automatically to prevent XSS) */}
        <p className="whitespace-pre-wrap break-words text-[13px] leading-snug text-kb-text">
          {message.text}
        </p>
      </div>
    </div>
  );
}
