import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useMatch } from "../hooks/useMatch";
import { usePredictions } from "../hooks/usePredictions";
import { useChat } from "../hooks/useChat";
import { useAskMatch } from "../hooks/useAskMatch";
import { useWicketAlerts } from "../hooks/useWicketAlerts";
import Scoreboard from "../components/Scoreboard";
import BattingTable from "../components/BattingTable";
import BallHistory from "../components/BallHistory";
import PredictionCard from "../components/PredictionCard";
import Leaderboard from "../components/Leaderboard";
import PredictionHistory from "../components/PredictionHistory";
import FanChat from "../components/FanChat";
import AskMatch from "../components/AskMatch";
import InningsSummaryCard from "../components/InningsSummaryCard";

const MOBILE_TABS = [
  { id: "scorecard", label: "Scorecard" },
  { id: "predictions", label: "Predict" },
  { id: "chat", label: "Fan Chat" },
  { id: "ask", label: "Ask AI" },
];

function ConnectionBadge({ status, reconnectAttempt, isOfflineMode }) {
  if (isOfflineMode) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
        <span className="h-2 w-2 rounded-full bg-amber-400" />
        Offline (Cached)
      </span>
    );
  }

  if (status === "connected") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        Connected
      </span>
    );
  }

  if (status === "reconnecting" || status === "connecting") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
        {status === "reconnecting"
          ? `Reconnecting${reconnectAttempt > 0 ? ` (#${reconnectAttempt})` : ""}...`
          : "Connecting..."}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-300">
      <span className="h-2 w-2 rounded-full bg-rose-400" />
      Disconnected
    </span>
  );
}

export default function LiveMatch() {
  const { id } = useParams();
  const matchId = id || "demo";
  const [activeTab, setActiveTab] = useState("scorecard");
  const [inningsSummaries, setInningsSummaries] = useState([]);
  const tabRefs = useRef({});

  const { user, isAuthenticated, isAdmin } = useAuth();
  const predictions = usePredictions(matchId, user);
  const chat = useChat(matchId, user);
  const askMatch = useAskMatch(matchId);
  const wicketAlerts = useWicketAlerts();

  const fetchInningsSummaries = useCallback(() => {
    api
      .get(`/api/matches/${encodeURIComponent(matchId)}/innings-summaries`)
      .then((res) => {
        if (Array.isArray(res.data?.summaries)) {
          setInningsSummaries(res.data.summaries);
        }
      })
      .catch(() => {
        // Non-fatal
      });
  }, [matchId]);

  useEffect(() => {
    fetchInningsSummaries();
    const handleOnline = () => fetchInningsSummaries();
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
    };
  }, [fetchInningsSummaries]);

  useEffect(() => {
    if (!wicketAlerts.alert) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        wicketAlerts.dismiss();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [wicketAlerts.alert, wicketAlerts.dismiss]);

  const handleSharedWsEvent = useCallback(
    (msg) => {
      if (msg?.type === "ball") {
        wicketAlerts.notifyBall(msg);
        return;
      }
      if (msg?.type === "replay_complete" && msg.replayedCount > 0) {
        fetchInningsSummaries();
      }
      if (msg?.type === "innings_summary" && msg.summary) {
        setInningsSummaries((prev) => {
          const exists = prev.some(
            (s) => s.inningsId === msg.summary.inningsId
          );
          return exists ? prev : [msg.summary, ...prev].slice(0, 6);
        });
        return;
      }
      predictions.handleWsEvent(msg);
      chat.handleWsEvent(msg);
    },
    [
      chat.handleWsEvent,
      fetchInningsSummaries,
      predictions.handleWsEvent,
      wicketAlerts.notifyBall,
    ]
  );

  const {
    match,
    balls,
    loading,
    error,
    lastUpdated,
    connectionStatus,
    reconnectAttempt,
    wsError,
    isUsingCache,
    isBrowserOnline,
    retry,
  } = useMatch(matchId, { onEvent: handleSharedWsEvent });

  const isOfflineMode = isUsingCache || !isBrowserOnline;
  const isOfflineWithData =
    match &&
    (isOfflineMode ||
      connectionStatus === "disconnected" ||
      connectionStatus === "reconnecting");

  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
    >
      {/* In-app wicket alert toast (distinct from background Web Push) */}
      {wicketAlerts.alert && (
        <div
          role="status"
          aria-live="polite"
          className="animate-fade-in fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-3 rounded-2xl border border-rose-500/40 bg-slate-900/95 px-4 py-3 shadow-2xl shadow-rose-950/50 backdrop-blur"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-500 text-xs font-black text-white">
            W
          </span>
          <div className="min-w-0 flex-1 text-xs">
            <p className="font-bold text-rose-300">
              In-App Alert: Wicket! ({wicketAlerts.alert.over})
            </p>
            <p className="truncate text-slate-200">
              {wicketAlerts.alert.batter} out &bull; {wicketAlerts.alert.score}
            </p>
          </div>
          <button
            type="button"
            onClick={wicketAlerts.dismiss}
            aria-label="Dismiss wicket alert"
            className="rounded px-1 text-slate-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400"
          >
            &times;
          </button>
        </div>
      )}

      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/"
            className="text-xs font-semibold uppercase tracking-wider text-emerald-400 transition hover:text-emerald-300"
          >
            &larr; Back to Home
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold text-white">
              Live Match Centre
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
              Simulated Demo Match
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400">
          <button
            type="button"
            onClick={wicketAlerts.toggle}
            aria-pressed={wicketAlerts.enabled}
            title="Toggle optional in-app wicket alerts (foreground only — not background Web Push)"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
              wicketAlerts.enabled
                ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                : "border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                wicketAlerts.enabled ? "bg-rose-400" : "bg-slate-600"
              }`}
            />
            In-App Wicket Alerts: {wicketAlerts.enabled ? "On" : "Off"}
          </button>

          <ConnectionBadge
            status={connectionStatus}
            reconnectAttempt={reconnectAttempt}
            isOfflineMode={isOfflineMode}
          />

          {lastUpdated && (
            <span className="hidden sm:inline">
              {isOfflineMode ? "Saved:" : "Updated:"}{" "}
              {lastUpdated.toLocaleTimeString()}
            </span>
          )}

          <button
            type="button"
            onClick={retry}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            {connectionStatus === "connected" ? "Reconnect" : "Retry"}
          </button>
        </div>
      </div>

      {/* Loading State */}
      {loading && !match && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/60 px-6 py-20 text-center">
          <svg
            className="h-8 w-8 animate-spin text-emerald-400"
            viewBox="0 0 24 24"
            fill="none"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
            />
          </svg>
          <p className="mt-4 text-sm font-medium text-slate-300">
            Loading live match data for{" "}
            <code className="text-emerald-300">{matchId}</code>...
          </p>
        </div>
      )}

      {/* Error State */}
      {!loading && error && !match && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 sm:p-8">
          <h2 className="text-lg font-bold text-rose-200">
            Unable to load match data
          </h2>
          <p className="mt-2 text-sm text-rose-100/80">{error}</p>
          <p className="mt-3 text-xs text-slate-300">
            Ensure the backend server is running and connected to MongoDB Atlas (
            <code className="rounded bg-slate-900 px-1.5 py-0.5">
              KrikbuzzLiveDB
            </code>
            ).
          </p>
          <button
            type="button"
            onClick={retry}
            className="mt-5 rounded-xl bg-rose-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-400"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && !match && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center">
          <h2 className="text-lg font-bold text-white">No match found</h2>
          <p className="mt-2 text-sm text-slate-400">
            No live match data was returned for ID{" "}
            <code className="text-emerald-300">{matchId}</code>.
          </p>
        </div>
      )}

      {/* Loaded Live Match Content */}
      {match && (
        <div className="space-y-6">
          {isOfflineWithData && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-200"
            >
              {isOfflineMode
                ? "Offline mode: displaying cached scorecard (not live)."
                : "Live stream interrupted — reconnecting automatically."}{" "}
              {lastUpdated
                ? `Last updated at ${lastUpdated.toLocaleTimeString()}. `
                : ""}
              {wsError ? `${wsError} ` : ""}
              {match.battingTeam} {match.totalRuns}/{match.wickets} ({match.overs} ov).
            </div>
          )}

          <Scoreboard
            match={match}
            recentBalls={balls}
            isOffline={isOfflineMode}
            connectionStatus={connectionStatus}
            lastUpdated={lastUpdated}
          />

          {/* Innings Summary (appears when an innings has completed) */}
          <InningsSummaryCard summaries={inningsSummaries} />

          {/* Mobile Tabs (lg:hidden) */}
          <div
            role="tablist"
            aria-label="Match centre sections"
            onKeyDown={(e) => {
              const idx = MOBILE_TABS.findIndex((t) => t.id === activeTab);
              if (idx === -1) return;
              let nextId = null;
              if (e.key === "ArrowRight") {
                e.preventDefault();
                nextId = MOBILE_TABS[(idx + 1) % MOBILE_TABS.length].id;
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                nextId =
                  MOBILE_TABS[(idx - 1 + MOBILE_TABS.length) % MOBILE_TABS.length].id;
              } else if (e.key === "Home") {
                e.preventDefault();
                nextId = MOBILE_TABS[0].id;
              } else if (e.key === "End") {
                e.preventDefault();
                nextId = MOBILE_TABS[MOBILE_TABS.length - 1].id;
              }
              if (nextId) {
                setActiveTab(nextId);
                tabRefs.current[nextId]?.focus();
              }
            }}
            className="grid grid-cols-4 gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1 lg:hidden"
          >
            {MOBILE_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  id={`tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-2 py-2 text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                    selected
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Scorecard & Commentary */}
          <div
            id="panel-scorecard"
            className={`${
              activeTab === "scorecard" ? "grid" : "hidden"
            } grid-cols-1 gap-6 lg:grid lg:grid-cols-5`}
          >
            <div className="min-w-0 lg:col-span-3">
              <BattingTable match={match} />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <BallHistory balls={balls} />
            </div>
          </div>

          {/* Predictions & Leaderboard */}
          <div
            id="panel-predictions"
            className={`${
              activeTab === "predictions" ? "grid" : "hidden"
            } grid-cols-1 gap-6 lg:grid lg:grid-cols-5`}
          >
            <div className="min-w-0 space-y-6 lg:col-span-3">
              <PredictionCard
                windowData={predictions.windowData}
                currentUser={predictions.currentUser}
                isAuthenticated={isAuthenticated}
                isAdmin={isAdmin}
                loading={predictions.loading}
                submitting={predictions.submitting}
                error={predictions.error}
                submitFeedback={predictions.submitFeedback}
                lastResult={predictions.lastResult}
                onSubmit={predictions.submit}
              />
              <PredictionHistory
                history={predictions.history}
                loading={predictions.loading}
                error={predictions.error}
              />
            </div>

            <div className="min-w-0 lg:col-span-2">
              <Leaderboard
                leaderboard={predictions.leaderboard}
                currentUserId={predictions.currentUser?.userId || null}
                loading={predictions.loading}
                error={predictions.error}
              />
            </div>
          </div>

          {/* Ask AI & Fan Chat */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div
              id="panel-ask"
              className={`min-w-0 ${activeTab === "ask" ? "block" : "hidden lg:block"}`}
            >
              <AskMatch
                answer={askMatch.answer}
                history={askMatch.history}
                loading={askMatch.loading}
                error={askMatch.error}
                onAsk={askMatch.ask}
                onClearError={askMatch.clearError}
              />
            </div>
            <div
              id="panel-chat"
              className={`min-w-0 ${activeTab === "chat" ? "block" : "hidden lg:block"}`}
            >
              <FanChat
                messages={chat.messages}
                currentUser={chat.currentUser}
                isAuthenticated={isAuthenticated}
                loading={chat.loading}
                loadingOlder={chat.loadingOlder}
                sending={chat.sending}
                error={chat.error}
                sendFeedback={chat.sendFeedback}
                hasMore={chat.hasMore}
                cooldownSeconds={chat.cooldownSeconds}
                connectionStatus={connectionStatus}
                onSend={chat.sendMessage}
                onLoadOlder={chat.loadOlder}
                onClearFeedback={chat.clearFeedback}
                onRetry={chat.refresh}
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
