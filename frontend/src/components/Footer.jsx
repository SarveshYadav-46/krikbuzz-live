export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-slate-800/80 bg-slate-950/90">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-center sm:flex-row sm:px-6 sm:text-left lg:px-8">
        <p className="text-sm text-slate-400">
          &copy; {year}{" "}
          <span className="font-semibold text-slate-200">Krikbuzz Live</span>.
          Real-time simulated cricket platform powered by MERN, WebSockets &amp;
          Groq AI.
        </p>
        <p className="text-xs text-slate-400">
          Simulated demo data only &bull; Not affiliated with live real-world
          broadcasts
        </p>
      </div>
    </footer>
  );
}
