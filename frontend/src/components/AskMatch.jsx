import { useEffect, useRef, useState } from "react";

const SUGGESTED_QUESTIONS = [
  "What is the current score?",
  "Who is the top scorer?",
  "What is the current run rate?",
  "How many boundaries have been hit?",
  "Show the most recent deliveries",
  "What is the chase target and required run rate?",
];

function getSpeechRecognitionConstructor() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export default function AskMatch({
  answer,
  history = [],
  loading = false,
  error = null,
  onAsk,
  onClearError,
}) {
  const [question, setQuestion] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState(null);
  const [voiceSupported] = useState(() => Boolean(getSpeechRecognitionConstructor()));
  const recognitionRef = useRef(null);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore teardown errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  const handleToggleVoice = () => {
    setVoiceError(null);
    const SpeechRec = getSpeechRecognitionConstructor();
    if (!SpeechRec) {
      setVoiceError(
        "Voice input is not supported in this browser. Please type your question."
      );
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setListening(true);
      };

      recognition.onresult = (event) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || "";
        if (transcript.trim()) {
          // Populate input so the user can review/edit before submitting
          setQuestion(transcript.trim().slice(0, 250));
          if (error && onClearError) onClearError();
        }
      };

      recognition.onerror = (event) => {
        if (event?.error === "not-allowed" || event?.error === "service-not-allowed") {
          setVoiceError(
            "Microphone permission denied. Allow microphone access or type your question."
          );
        } else if (event?.error === "no-speech") {
          setVoiceError("No speech detected. Try again and speak clearly.");
        } else {
          setVoiceError("Voice recognition error. Please type your question.");
        }
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      // Permission is requested strictly inside this user-initiated click handler
      recognition.start();
    } catch {
      setVoiceError("Unable to start voice recognition on this device.");
      setListening(false);
    }
  };

  const submitQuestion = async (rawQuestion) => {
    const text = rawQuestion ?? question;
    if (!text.trim() || loading) return;
    const res = await onAsk(text);
    if (res?.ok && rawQuestion === undefined) {
      setQuestion("");
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    void submitQuestion();
  };

  return (
    <section
      aria-label="Ask the Match AI Assistant"
      className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-white">Ask the Match</h2>
          <p className="text-xs text-slate-400">
            Grounded answers computed strictly from MongoDB match data
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-300">
          AI Assistant
        </span>
      </div>

      <div className="space-y-4 p-5">
        {/* Suggested question chips */}
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => {
                setQuestion(q);
                void submitQuestion(q);
              }}
              className="rounded-full border border-slate-700 bg-slate-950/70 px-3 py-1 text-xs text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Question form with optional browser Voice Input */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex flex-1 items-center gap-2">
            <input
              type="text"
              value={question}
              maxLength={250}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (error && onClearError) onClearError();
              }}
              placeholder="Ask about score, top scorer, run rate, boundaries, target..."
              aria-label="Ask a question about the match"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 transition focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            <button
              type="button"
              onClick={handleToggleVoice}
              disabled={!voiceSupported || loading}
              aria-label={
                !voiceSupported
                  ? "Voice input not supported in this browser"
                  : listening
                  ? "Stop voice input"
                  : "Start voice input"
              }
              aria-pressed={listening}
              title={
                !voiceSupported
                  ? "Voice input unavailable in this browser"
                  : listening
                  ? "Listening... click to stop"
                  : "Speak your question"
              }
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-40 ${
                listening
                  ? "animate-pulse border-rose-400 bg-rose-500/20 text-rose-300"
                  : "border-slate-700 bg-slate-950 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300"
              }`}
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8"
                />
              </svg>
            </button>
          </div>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex h-10 items-center justify-center rounded-xl bg-emerald-500 px-5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            {loading ? "Thinking..." : "Ask"}
          </button>
        </form>

        {/* Voice hint / error */}
        {listening && (
          <p className="text-xs font-medium text-emerald-300" role="status">
            Listening... speak your question, then review and click Ask.
          </p>
        )}
        {!voiceSupported && (
          <p className="text-[11px] text-slate-400">
            Voice input is unavailable in this browser; normal text input works as usual.
          </p>
        )}
        {voiceError && (
          <div
            role="alert"
            className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-200"
          >
            {voiceError}
          </div>
        )}

        {/* Error state */}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs text-slate-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            Checking live match statistics...
          </div>
        )}

        {/* Active answer */}
        {!loading && answer && (
          <div
            className={`animate-fade-in rounded-xl border p-4 ${
              answer.supported
                ? "border-emerald-500/25 bg-emerald-500/10"
                : "border-amber-500/25 bg-amber-500/10"
            }`}
          >
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span
                className={`font-semibold uppercase tracking-wide ${
                  answer.supported ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {answer.supported ? `Intent: ${answer.intent}` : "Unsupported Question"}
              </span>
              <span className="rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                {answer.classifier === "gemini"
                  ? "Gemini AI"
                  : answer.classifier === "groq"
                  ? "Groq Classifier"
                  : answer.classifier === "secondary"
                  ? "Secondary AI"
                  : answer.classifier === "guard"
                  ? "Safety Guard"
                  : "Rule Fallback"}
              </span>
            </div>
            <p className="text-sm font-medium leading-relaxed text-white">
              {answer.answer}
            </p>
          </div>
        )}

        {/* Compact recent Q&A history */}
        {history.length > 1 && (
          <div className="border-t border-slate-800/80 pt-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Previous Questions
            </p>
            <ul className="space-y-2">
              {history.slice(1, 4).map((item) => (
                <li
                  key={item.id}
                  className="rounded-lg border border-slate-800/70 bg-slate-950/50 px-3 py-2 text-xs"
                >
                  <p className="font-medium text-slate-300">{item.question}</p>
                  <p className="mt-0.5 text-slate-400">{item.answer}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
