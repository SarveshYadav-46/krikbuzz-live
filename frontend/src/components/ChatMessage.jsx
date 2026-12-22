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
        className={`max-w-[85%] rounded-2xl border px-3.5 py-2.5 sm:max-w-[78%] ${
          isOwn
            ? "rounded-br-sm border-emerald-500/30 bg-emerald-500/15 text-emerald-50"
            : "rounded-bl-sm border-slate-800 bg-slate-950/80 text-slate-100"
        }`}
      >
        <div className="mb-1 flex items-center gap-2 text-[11px]">
          <span
            className={`font-semibold ${
              isOwn ? "text-emerald-300" : "text-sky-300"
            }`}
          >
            {isOwn ? `${message.userName} (You)` : message.userName}
          </span>
          <span className="tabular-nums text-slate-500">
            {formatTime(message.createdAt)}
          </span>
        </div>

        {/* Rendered strictly as safe plain text (React escapes HTML automatically to prevent XSS) */}
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
          {message.text}
        </p>
      </div>
    </div>
  );
}
