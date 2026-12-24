export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="kb-theme-surface border-t border-kb-border bg-kb-surface">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-4 text-center sm:flex-row sm:px-6 sm:text-left lg:px-8">
        <p className="text-xs text-kb-muted">
          &copy; {year}{" "}
          <span className="font-semibold text-kb-text">Krikbuzz Live</span>.
          Real-time simulated cricket platform powered by MERN, WebSockets &amp;
          Groq AI.
        </p>
        <p className="text-[11px] text-kb-subtle">
          Simulated demo data only &bull; Not affiliated with live broadcasts
        </p>
      </div>
    </footer>
  );
}
