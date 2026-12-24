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
    iconClass: "border-emerald-600/25 bg-[var(--kb-accent-soft)] text-kb-accent-text",
    icon: "M13 10V3L4 14h7v7l9-11h-7z",
  },
  {
    title: "Grounded Groq AI Features",
    description:
      "Ball-by-ball commentary, innings summaries, Ask the Match Q&A, and contextual chat moderation.",
    badge: "Groq AI",
    iconClass: "border-indigo-500/30 bg-[var(--kb-ai-soft)] text-kb-ai-text",
    icon: "M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z",
  },
  {
    title: "Predictions & Live Fan Chat",
    description:
      "Upcoming-over run predictions with automatic scoring, live leaderboard, and rate-limited moderated fan chat.",
    badge: "Interactive",
    iconClass: "border-sky-500/30 bg-[var(--kb-info-soft)] text-kb-info-text",
    icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z",
  },
];

function StatusBadge({ status }) {
  if (status === "loading") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-[var(--kb-warning-soft)] px-2.5 py-0.5 text-[11px] font-bold text-kb-warning-text">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-kb-warning" />
        Checking
      </span>
    );
  }
  if (status === "success") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-[var(--kb-accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-kb-accent-text">
        <span className="h-1.5 w-1.5 rounded-full bg-kb-accent" />
        Online
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/35 bg-[var(--kb-danger-soft)] px-2.5 py-0.5 text-[11px] font-bold text-kb-danger-text">
      <span className="h-1.5 w-1.5 rounded-full bg-kb-danger" />
      Offline
    </span>
  );
}

function HeroScorePreview({ match, loading, isCached, cachedAt }) {
  if (loading) {
    return (
      <div
        aria-label="Loading demo score preview"
        className="kb-card-shadow rounded-[12px] border border-kb-border bg-kb-surface p-5"
      >
        <div className="h-4 w-28 animate-pulse rounded bg-kb-surface-2" />
        <div className="mt-4 h-9 w-44 animate-pulse rounded bg-kb-surface-2" />
        <div className="mt-3 h-4 w-36 animate-pulse rounded bg-kb-surface-2" />
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          <div className="h-12 animate-pulse rounded-lg bg-kb-surface-2" />
          <div className="h-12 animate-pulse rounded-lg bg-kb-surface-2" />
          <div className="h-12 animate-pulse rounded-lg bg-kb-surface-2" />
        </div>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="kb-card-shadow rounded-[12px] border border-kb-border bg-kb-surface p-5">
        <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-[var(--kb-ai-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-ai-text">
          Simulated T20 Demo
        </span>
        <div className="mt-4 flex items-center gap-2.5">
          <TeamFlag team="India" className="h-5 w-8" />
          <span className="text-base font-extrabold text-kb-text">India</span>
          <span className="text-xs font-semibold uppercase text-kb-subtle">vs</span>
          <TeamFlag team="Australia" className="h-5 w-8" />
          <span className="text-base font-extrabold text-kb-text">Australia</span>
        </div>
        <p className="mt-2.5 text-xs leading-relaxed text-kb-muted">
          Connect to the backend server to stream the live simulated match and
          real-time predictions.
        </p>
        <Link
          to="/live"
          className="mt-4 inline-flex w-full items-center justify-center rounded-[10px] bg-kb-accent px-4 py-2 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover"
        >
          Open Match Centre &rarr;
        </Link>
      </div>
    );
  }

  const isChasing = match.innings === 2 && match.target !== null;

  return (
    <div className="kb-card-shadow rounded-[12px] border border-emerald-600/30 bg-kb-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {isCached ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-[var(--kb-warning-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-warning-text">
            <span className="h-1.5 w-1.5 rounded-full bg-kb-warning" />
            Cached Snapshot
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-[var(--kb-accent-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-accent-text">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-kb-accent" />
            Live Sim Preview
          </span>
        )}
        <span className="text-[10px] font-bold uppercase tracking-wide text-kb-ai-text">
          Simulated Match
        </span>
      </div>

      <div className="mt-4 flex items-center gap-2 text-xs font-semibold text-kb-text">
        <TeamFlag team={match.teamA} className="h-4 w-6" />
        <span>{match.teamA}</span>
        <span className="text-kb-subtle">vs</span>
        <TeamFlag team={match.teamB} className="h-4 w-6" />
        <span>{match.teamB}</span>
      </div>

      <div className="mt-3 flex items-baseline gap-2.5">
        <span className="text-xs font-bold text-kb-accent-text">
          {match.battingTeam}
        </span>
        <span className="text-3xl font-black tabular-nums tracking-tight text-kb-text">
          {match.totalRuns}/{match.wickets}
        </span>
        <span className="text-xs font-semibold tabular-nums text-kb-muted">
          ({match.overs} ov)
        </span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-kb-border bg-kb-inset p-2 text-center">
          <div className="text-[10px] font-semibold uppercase text-kb-muted">CRR</div>
          <div className="mt-0.5 text-sm font-extrabold tabular-nums text-kb-accent-text">
            {Number(match.runRate || 0).toFixed(2)}
          </div>
        </div>
        <div className="rounded-lg border border-kb-border bg-kb-inset p-2 text-center">
          <div className="text-[10px] font-semibold uppercase text-kb-muted">Innings</div>
          <div className="mt-0.5 text-sm font-extrabold tabular-nums text-kb-text">
            {match.innings}
          </div>
        </div>
        <div className="rounded-lg border border-kb-border bg-kb-inset p-2 text-center">
          <div className="text-[10px] font-semibold uppercase text-kb-muted">
            {isChasing ? "Target" : "Ball #"}
          </div>
          <div className="mt-0.5 text-sm font-extrabold tabular-nums text-kb-text">
            {isChasing ? match.target : match.lastSeq}
          </div>
        </div>
      </div>

      {isCached && cachedAt && (
        <p className="mt-2.5 text-[11px] font-medium text-kb-warning-text">
          Offline snapshot saved at {new Date(cachedAt).toLocaleTimeString()} (not live).
        </p>
      )}

      <Link
        to={`/matches/${encodeURIComponent(match.matchId)}`}
        className="mt-4 inline-flex w-full items-center justify-center rounded-[10px] bg-kb-accent px-4 py-2.5 text-xs font-bold text-kb-accent-fg hover:bg-kb-accent-hover"
      >
        Open Live Match Centre &rarr;
      </Link>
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
      {/* Compact Hero */}
      <section className="pitch-grid border-b border-kb-border">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-[var(--kb-accent-soft)] px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-kb-accent-text">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-kb-accent" />
                  Real-Time AI Cricket Platform
                </span>
                <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-[var(--kb-ai-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-ai-text">
                  Simulated Demo Match
                </span>
              </div>

              <h1 className="mt-4 text-3xl font-black tracking-tight text-kb-text sm:text-4xl lg:text-5xl">
                Every ball. Every call.{" "}
                <span className="text-kb-accent-text">Live with AI.</span>
              </h1>

              <p className="mt-3.5 max-w-2xl text-sm leading-relaxed text-kb-muted sm:text-base">
                Experience <strong className="text-kb-text">Krikbuzz Live</strong>{" "}
                &mdash; a real-time cricket match centre featuring a{" "}
                <strong className="text-kb-text">
                  simulated India vs Australia T20 match
                </strong>
                , grounded Groq AI commentary, over predictions, live leaderboard,
                and moderated fan chat.
              </p>

              <div className="mt-6 flex flex-wrap gap-2.5">
                <Link
                  to="/live"
                  className="inline-flex items-center justify-center rounded-[10px] bg-kb-accent px-5 py-2.5 text-sm font-bold text-kb-accent-fg hover:bg-kb-accent-hover"
                >
                  Open Live Match Centre &rarr;
                </Link>
                <a
                  href="#status"
                  className="inline-flex items-center justify-center rounded-[10px] border border-kb-border bg-kb-surface px-5 py-2.5 text-sm font-semibold text-kb-text hover:border-kb-accent"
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

      {/* Featured Match */}
      <section className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 lg:px-8">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-kb-text">
              Simulated Demo Match Preview
            </h2>
            <p className="text-xs text-kb-muted">
              Simulated data for demonstration &mdash; no external broadcast API connected.
            </p>
          </div>
          <Link
            to="/live"
            className="text-xs font-bold text-kb-accent-text hover:underline"
          >
            Enter Match Centre &rarr;
          </Link>
        </div>

        {matchesState.isCached && (
          <div
            role="status"
            className="mb-3 rounded-lg border border-amber-500/35 bg-[var(--kb-warning-soft)] px-3.5 py-2 text-xs font-medium text-kb-warning-text"
          >
            Offline preview: showing locally cached scorecard (not live).
          </div>
        )}

        {matchesState.loading && (
          <div className="rounded-[12px] border border-kb-border bg-kb-surface p-5 text-xs text-kb-muted">
            Loading live demo match preview...
          </div>
        )}

        {!matchesState.loading && matchesState.error && (
          <div className="rounded-[12px] border border-red-500/30 bg-[var(--kb-danger-soft)] p-5 text-xs text-kb-danger-text">
            {matchesState.error}
          </div>
        )}

        {!matchesState.loading &&
          !matchesState.error &&
          matchesState.items.length === 0 && (
            <div className="rounded-[12px] border border-kb-border bg-kb-surface p-5 text-xs text-kb-muted">
              No active matches found. Ensure the backend server is running.
            </div>
          )}

        {!matchesState.loading && matchesState.items.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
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

      {/* Highlights */}
      <section className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 lg:px-8">
        <div className="grid gap-4 md:grid-cols-3">
          {highlights.map((card) => (
            <article
              key={card.title}
              className="kb-card-shadow rounded-[12px] border border-kb-border bg-kb-surface p-4 hover:border-kb-accent"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${card.iconClass}`}
                >
                  <svg
                    className="h-4 w-4"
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
                <span className="rounded-md bg-kb-surface-2 px-2 py-0.5 text-[10px] font-bold text-kb-accent-text">
                  {card.badge}
                </span>
              </div>
              <h3 className="mt-3 text-sm font-bold text-kb-text">
                {card.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-kb-muted">
                {card.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Health Diagnostics */}
      <section
        id="status"
        className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="kb-card-shadow rounded-[12px] border border-kb-border bg-kb-surface p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-kb-text">
                System Health Diagnostics
              </h2>
              <p className="mt-0.5 text-xs text-kb-muted">
                Endpoint:{" "}
                <code className="rounded bg-kb-inset px-1.5 py-0.5 text-[11px] text-kb-accent-text">
                  GET {API_BASE_URL}/api/health/details
                </code>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={status} />
              <button
                type="button"
                onClick={retry}
                disabled={status === "loading"}
                className="h-8 rounded-lg border border-kb-border bg-kb-inset px-3 text-xs font-semibold text-kb-text hover:border-kb-accent disabled:opacity-50"
              >
                {status === "loading" ? "Checking..." : "Retry"}
              </button>
            </div>
          </div>

          <div className="mt-4">
            {status === "loading" && (
              <div className="rounded-lg border border-amber-500/25 bg-[var(--kb-warning-soft)] p-3 text-xs text-kb-warning-text">
                Connecting to the Krikbuzz Live backend server...
              </div>
            )}

            {status === "success" && data && (
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-lg border border-kb-border bg-kb-inset p-3">
                  <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
                    API Status
                  </dt>
                  <dd className="mt-0.5 text-sm font-bold text-kb-accent-text">
                    {data.status}
                  </dd>
                </div>
                <div className="rounded-lg border border-kb-border bg-kb-inset p-3">
                  <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
                    Database
                  </dt>
                  <dd className="mt-0.5 text-sm font-bold capitalize text-kb-text">
                    {data.database} ({data.databaseName || "KrikbuzzLiveDB"})
                  </dd>
                </div>
                <div className="rounded-lg border border-kb-border bg-kb-inset p-3">
                  <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
                    Environment
                  </dt>
                  <dd className="mt-0.5 text-sm font-bold capitalize text-kb-text">
                    {data.environment}
                  </dd>
                </div>
                <div className="rounded-lg border border-kb-border bg-kb-inset p-3">
                  <dt className="text-[10px] font-semibold uppercase tracking-wider text-kb-muted">
                    Uptime
                  </dt>
                  <dd className="mt-0.5 text-sm font-bold tabular-nums text-kb-text">
                    {data.uptime}s
                  </dd>
                </div>
              </dl>
            )}

            {status === "error" && (
              <div className="rounded-lg border border-red-500/30 bg-[var(--kb-danger-soft)] p-3.5">
                <p className="text-xs font-bold text-kb-danger-text">
                  Could not connect to the backend server.
                </p>
                <p className="mt-1 text-xs text-kb-muted">{error}</p>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
