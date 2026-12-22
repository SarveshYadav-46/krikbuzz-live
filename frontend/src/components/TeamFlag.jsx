/**
 * Accessible inline SVG country flags (zero external CDN dependency, works offline).
 */
export default function TeamFlag({ team, className = "h-5 w-7" }) {
  const normalized = String(team || "").toLowerCase();

  if (normalized === "india") {
    return (
      <svg
        viewBox="0 0 36 24"
        className={`inline-block shrink-0 rounded-[3px] ring-1 ring-white/15 ${className}`}
        role="img"
        aria-label="India flag"
      >
        <rect width="36" height="8" y="0" fill="#FF9933" />
        <rect width="36" height="8" y="8" fill="#FFFFFF" />
        <rect width="36" height="8" y="16" fill="#138808" />
        <circle cx="18" cy="12" r="2.7" fill="none" stroke="#000080" strokeWidth="0.9" />
        <circle cx="18" cy="12" r="0.65" fill="#000080" />
      </svg>
    );
  }

  if (normalized === "australia") {
    return (
      <svg
        viewBox="0 0 36 24"
        className={`inline-block shrink-0 rounded-[3px] ring-1 ring-white/15 ${className}`}
        role="img"
        aria-label="Australia flag"
      >
        <rect width="36" height="24" fill="#002B7F" />
        {/* Stylized canton */}
        <rect width="16" height="11" fill="#012169" />
        <path d="M0 0 L16 11 M16 0 L0 11" stroke="#FFFFFF" strokeWidth="2" />
        <path d="M0 0 L16 11 M16 0 L0 11" stroke="#C8102E" strokeWidth="0.9" />
        <path d="M8 0 V11 M0 5.5 H16" stroke="#FFFFFF" strokeWidth="3.2" />
        <path d="M8 0 V11 M0 5.5 H16" stroke="#C8102E" strokeWidth="1.6" />
        {/* Southern Cross stars */}
        <circle cx="27" cy="5.5" r="1.1" fill="#FFFFFF" />
        <circle cx="31" cy="10" r="1.1" fill="#FFFFFF" />
        <circle cx="27" cy="18.5" r="1.2" fill="#FFFFFF" />
        <circle cx="22.5" cy="11.5" r="1.0" fill="#FFFFFF" />
        <circle cx="8" cy="17.5" r="1.9" fill="#FFFFFF" />
      </svg>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[3px] bg-slate-800 text-[10px] font-bold uppercase text-slate-300 ring-1 ring-white/15 ${className}`}
      aria-label={`${team || "Team"} badge`}
    >
      {(team || "?").slice(0, 2)}
    </span>
  );
}
