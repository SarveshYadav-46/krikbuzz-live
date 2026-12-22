import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useHealthCheck } from "../hooks/useHealthCheck";
import { API_BASE_URL } from "../services/api";
import { fetchMatches } from "../services/matchService";
import { loadCachedScorecard } from "../utils/offlineCache";
import MatchCard from "../components/MatchCard";
import TeamFlag from "../components/TeamFlag";

const highlights = [
  {
    title: "Real-Time WebSocket Engine",
    description:
      "Low-latency ball broadcasts with sequence tracking, reconnect replay, and zero duplicate deliveries.",
    badge: "WebSockets",
    accent: "from-emerald-500/20 to-emerald-500/5 border-emerald-500/30 text-emerald-300",
    icon: "M13 10V3L4 14h7v7l9-11h-7z",
  },
  {
    title: "Grounded Groq AI Features",
    description:
      "Ball-by-ball commentary, innings summaries, Ask the Match Q&A, and contextual chat moderation powered by qwen/qwen3.8-27b.",
    badge: "Groq AI",
    accent: "from-indigo-500/20 to-indigo-500/5 border-indigo-500/30 text-indigo-300",
    icon: "M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z",
  },
  {
    title: "Predictions & Live Fan Chat",
    description:
      "Upcoming-over run predictions with automatic scoring, live leaderboard, and rate-limited moderated fan chat.",
    badge: "Interactive",
    accent: "from-sky-500/20 to-sky-500/5 border-sky-500/30 text-sky-300",
    icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z",
  },
];

function StatusBadge({ status }) {
  if (status === "loading") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
        Checking
      </span>
    );
  }

  if (status === "success") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        Online
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-300">
      <span className="h-2 w-2 rounded-full bg-rose-400" />
      Offline
    </span>
  );
}

function HeroScorePreview({ match, loading, isCached, cachedAt }) {
  if (loading) {
    return (
      <div
        aria-label="Loading demo score preview"
        className="rounded-3xl border border-slate-800 bg-slate-900/75 p-6 shadow-2xl backdrop-blur"
      >
        <div className="h-4 w-32 animate-pulse rounded bg-slate-800" />
        <div className="mt-5 h-10 w-48 animate-pulse rounded bg-slate-800" />
        <div className="mt-3 h-4 w-40 animate-pulse rounded bg-slate-800" />
        <div className="mt-6 grid grid-cols-3 gap-3">
          <div className="h-14 animate-pulse rounded-xl bg-slate-800/80" />
          <div className="h-14 animate-pulse rounded-xl bg-slate-800/80" />
          <div className="h-14 animate-pulse rounded-xl bg-slate-800/80" />
        </div>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900/90 to-slate-950 p-6 shadow-2xl">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
          Simulated T20 Demo
        </span>
        <div className="mt-5 flex items-center gap-3">
          <TeamFlag team="India" className="h-6 w-9" />
          <span className="text-lg font-extrabold text-white">India</span>
          <span className="text-xs font-semibold uppercase text-slate-400">vs</span>
          <TeamFlag team="Australia" className="h-6 w-9" />
          <span className="text-lg font-extrabold text-white">Australia</span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-400">
          Start the backend server to connect to the live simulated match stream
          and real-time predictions.
        </p>
        <Link
          to="/live"
          className="mt-5 inline-flex w-full items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm font-bold text-emerald-300 transition hover:bg-emerald-500/20"
        >
          Open Match Centre &rarr;
        </Link>
      </div>
    );
  }

  const isChasing = match.innings === 2 && match.target !== null;

  return (
    <div className="relative overflow-hidden rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-slate-900/95 via-slate-900 to-slate-950 p-6 shadow-2xl shadow-emerald-950/30">
      <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-emerald-500/10 blur-2xl" />
      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {isCached ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              Cached Snapshot
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-emerald-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              Live Sim Preview
            </span>
          )}
          <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
            Simulated Match
          </span>
        </div>

        <div className="mt-5 flex items-center gap-2.5 text-sm font-semibold text-slate-200">
          <TeamFlag team={match.teamA} className="h-4 w-6" />
          <span>{match.teamA}</span>
          <span className="text-slate-400">vs</span>
          <TeamFlag team={match.teamB} className="h-4 w-6" />
          <span>{match.teamB}</span>
        </div>

        <div className="mt-4 flex items-baseline gap-3">
          <span className="text-sm font-bold text-emerald-300">
            {match.battingTeam}
          </span>
          <span className="text-4xl font-black tabular-nums tracking-tight text-white">
            {match.totalRuns}/{match.wickets}
          </span>
          <span className="text-sm font-semibold tabular-nums text-slate-400">
            ({match.overs} ov)
          </span>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              CRR
            </div>
            <div className="mt-0.5 text-base font-extrabold tabular-nums text-emerald-400">
              {Number(match.runRate || 0).toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Innings
            </div>
            <div className="mt-0.5 text-base font-extrabold tabular-nums text-white">
              {match.innings}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {isChasing ? "Target" : "Ball #"}
            </div>
            <div className="mt-0.5 text-base font-extrabold tabular-nums text-white">
              {isChasing ? match.target : match.lastSeq}
            </div>
          </div>
        </div>

        {isCached && cachedAt && (
          <p className="mt-3 text-[11px] font-medium text-amber-300">
            Offline snapshot saved at {new Date(cachedAt).toLocaleTimeString()} (not live).
          </p>
        )}

        <Link
          to={`/matches/${encodeURIComponent(match.matchId)}`}
          className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
        >
          Open Live Match Centre &rarr;
        </Link>
      </div>
    </div>
  );
}

export default function Home() {
  const { status, data, error, retry } = useHealthCheck();
  const [matchesState, setMatchesState] = useState({
    loading: true,
    items: [],
    error: null,
    isCached: false,
    cachedAt: null,
  });

  useEffect(() => {
    let active = true;

    const loadMatches = async () => {
      try {
        const items = await fetchMatches();
        if (active) {
          setMatchesState({
            loading: false,
            items,
            error: null,
            isCached: false,
            cachedAt: null,
          });
        }
      } catch (err) {
        if (active) {
          const cached = loadCachedScorecard("demo");
          if (cached?.match) {
            setMatchesState({
              loading: false,
              items: [cached.match],
              error: null,
              isCached: true,
              cachedAt: cached.cachedAt,
            });
          } else {
            setMatchesState({
              loading: false,
              items: [],
              error:
                err.response?.data?.message ||
                err.message ||
                "Unable to fetch matches.",
              isCached: false,
              cachedAt: null,
            });
          }
        }
      }
    };

    void loadMatches();
    return () => {
      active = false;
    };
  }, []);

  const featuredMatch = matchesState.items[0] || null;

  return (
    <main id="main-content" className="flex-1">
      {/* Hero Section */}
      <section className="pitch-grid relative overflow-hidden border-b border-slate-800/80">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  Real-Time AI Cricket Platform
                </span>
                <span className="inline-flex items-center rounded-full border border-indigo-500/35 bg-indigo-500/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-indigo-200">
                  Simulated Demo Match
                </span>
              </div>

              <h1 className="mt-6 text-4xl font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
                Every ball. Every call.{" "}
                <span className="bg-gradient-to-r from-emerald-300 via-teal-300 to-sky-400 bg-clip-text text-transparent">
                  Live with AI.
                </span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Experience <strong>Krikbuzz Live</strong> &mdash; an original,
                installable real-time cricket match centre featuring a{" "}
                <strong>simulated India vs Australia T20 match</strong> (not a
                real-world broadcast feed), grounded Groq AI commentary,
                over-by-over predictions, live leaderboard, and moderated fan
                chat.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  to="/live"
                  className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
                >
                  Open Live Match Centre &rarr;
                </Link>
                <a
                  href="#status"
                  className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900/75 px-6 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-400"
                >
                  System Status
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <HeroScorePreview
                match={featuredMatch}
                loading={matchesState.loading}
                isCached={matchesState.isCached}
                cachedAt={matchesState.cachedAt}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Featured Demo Match Section */}
      <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6 lg:px-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">
              Simulated Demo Match Preview
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Clearly simulated for demonstration &mdash; no external real-world
              cricket APIs connected.
            </p>
          </div>
          <Link
            to="/live"
            className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
          >
            Enter Match Centre &rarr;
          </Link>
        </div>

        {matchesState.isCached && (
          <div
            role="status"
            className="mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-200"
          >
            Offline preview: showing locally cached scorecard (not live).
          </div>
        )}

        {matchesState.loading && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-400">
            Loading live demo match preview...
          </div>
        )}

        {!matchesState.loading && matchesState.error && (
          <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-6 text-sm text-rose-200">
            {matchesState.error}
          </div>
        )}

        {!matchesState.loading &&
          !matchesState.error &&
          matchesState.items.length === 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-400">
              No active matches found. Start the backend server to initialize
              the simulated demo match.
            </div>
          )}

        {!matchesState.loading && matchesState.items.length > 0 && (
          <div className="grid gap-5 lg:grid-cols-2">
            {matchesState.items.map((match) => (
              <MatchCard
                key={match.matchId}
                match={
                  matchesState.isCached
                    ? { ...match, status: "cached" }
                    : match
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Platform Highlights */}
      <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-3">
          {highlights.map((card) => (
            <article
              key={card.title}
              className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 transition hover:border-emerald-500/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border bg-gradient-to-br ${card.accent}`}
                >
                  <svg
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d={card.icon}
                    />
                  </svg>
                </span>
                <span className="inline-block rounded-md bg-slate-800 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                  {card.badge}
                </span>
              </div>
              <h3 className="mt-4 text-base font-bold text-white">
                {card.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                {card.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Backend Health Status Section */}
      <section
        id="status"
        className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8"
      >
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-bold text-white">
                System Health Diagnostics
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Endpoint:{" "}
                <code className="rounded bg-slate-800 px-2 py-0.5 text-xs text-emerald-300">
                  GET {API_BASE_URL}/api/health/details
                </code>
              </p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={status} />
              <button
                type="button"
                onClick={retry}
                disabled={status === "loading"}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {status === "loading" ? "Checking..." : "Retry"}
              </button>
            </div>
          </div>

          <div className="mt-6">
            {status === "loading" && (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-amber-200">
                Connecting to the Krikbuzz Live backend server...
              </div>
            )}

            {status === "success" && data && (
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <dt className="text-xs uppercase tracking-wider text-slate-400">
                    API Status
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-emerald-300">
                    {data.status}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <dt className="text-xs uppercase tracking-wider text-slate-400">
                    Database
                  </dt>
                  <dd className="mt-1 text-sm font-bold capitalize text-white">
                    {data.database} ({data.databaseName || "KrikbuzzLiveDB"})
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <dt className="text-xs uppercase tracking-wider text-slate-400">
                    Environment
                  </dt>
                  <dd className="mt-1 text-sm font-bold capitalize text-white">
                    {data.environment}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                  <dt className="text-xs uppercase tracking-wider text-slate-400">
                    Uptime
                  </dt>
                  <dd className="mt-1 text-sm font-bold tabular-nums text-white">
                    {data.uptime}s
                  </dd>
                </div>
              </dl>
            )}

            {status === "error" && (
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-5">
                <p className="text-sm font-semibold text-rose-300">
                  Could not connect to the backend server.
                </p>
                <p className="mt-1 text-sm text-rose-200/80">{error}</p>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
