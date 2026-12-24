import { useEffect, useRef, useState } from "react";
import { MicIcon } from "./Icons";

const SUGGESTED_QUESTIONS = [
  "Who is the top scorer?",
  "What is the current run rate?",
  "Summarize the current innings.",
  "What happened in the previous over?",
  "What is the current match situation?",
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
  variant = "card",
}) {
  const [question, setQuestion] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState(null);
  const [voiceSupported] = useState(() => Boolean(getSpeechRecognitionConstructor()));
  const recognitionRef = useRef(null);

  const isDrawer = variant === "drawer";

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

      recognition.onstart = () => setListening(true);

      recognition.onresult = (event) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || "";
        if (transcript.trim()) {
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
      className={
        isDrawer
          ? "space-y-3.5"
          : "kb-card-shadow overflow-hidden rounded-[12px] border border-kb-border bg-kb-surface"
      }
    >
      {!isDrawer && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-kb-border px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-kb-text">Ask the Match</h2>
            <p className="text-[11px] text-kb-muted">
              Grounded answers from live MongoDB match data
            </p>
          </div>
          <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-[var(--kb-ai-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kb-ai-text">
            AI Assistant
          </span>
        </div>
      )}

      <div className={isDrawer ? "space-y-3.5" : "space-y-3.5 p-4"}>
        {/* Suggested question chips */}
        <div>
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-kb-muted">
            Suggested Questions
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => {
                  setQuestion(q);
                  void submitQuestion(q);
                }}
                className="rounded-full border border-kb-border bg-kb-inset px-2.5 py-1 text-[11px] font-medium text-kb-text hover:border-kb-ai hover:text-kb-ai-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-ai disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Question form with optional browser Voice Input */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={question}
              maxLength={250}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (error && onClearError) onClearError();
              }}
              placeholder="Ask about score, top scorer, run rate..."
              aria-label="Ask a question about the match"
              className="h-9 min-w-0 flex-1 rounded-[10px] border border-kb-border bg-kb-inset px-3 text-[13px] text-kb-text placeholder-kb-subtle focus:border-kb-ai focus:outline-none focus:ring-1 focus:ring-kb-ai"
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
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-ai disabled:cursor-not-allowed disabled:opacity-40 ${
                listening
                  ? "animate-pulse border-red-500 bg-[var(--kb-danger-soft)] text-kb-danger-text"
                  : "border-kb-border bg-kb-inset text-kb-muted hover:border-kb-ai hover:text-kb-ai-text"
              }`}
            >
              <MicIcon className="h-4 w-4" />
            </button>
          </div>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex h-9 w-full items-center justify-center rounded-[10px] bg-kb-ai px-4 text-xs font-bold text-kb-ai-fg hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-kb-ai disabled:cursor-not-allowed disabled:bg-kb-surface-2 disabled:text-kb-subtle"
          >
            {loading ? "Thinking..." : "Ask Assistant"}
          </button>
        </form>

        {listening && (
          <p className="text-[11px] font-medium text-kb-accent-text" role="status">
            Listening... speak your question, then click Ask Assistant.
          </p>
        )}
        {voiceError && (
          <div
            role="alert"
            className="rounded-lg border border-amber-500/30 bg-[var(--kb-warning-soft)] px-3 py-2 text-[11px] font-medium text-kb-warning-text"
          >
            {voiceError}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/30 bg-[var(--kb-danger-soft)] px-3 py-2 text-xs font-medium text-kb-danger-text"
          >
            {error}
          </div>
        )}

        {loading && (
          <div className="flex items-center gap-2 rounded-lg border border-kb-border bg-kb-inset px-3 py-2.5 text-xs text-kb-muted">
            <span className="h-2 w-2 animate-pulse rounded-full bg-kb-ai" />
            Checking live match statistics...
          </div>
        )}

        {!loading && answer && (
          <div
            className={`animate-fade-in rounded-[10px] border p-3 ${
              answer.supported
                ? "border-emerald-600/30 bg-[var(--kb-accent-soft)]"
                : "border-amber-500/30 bg-[var(--kb-warning-soft)]"
            }`}
          >
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px]">
              <span
                className={`font-bold uppercase tracking-wide ${
                  answer.supported ? "text-kb-accent-text" : "text-kb-warning-text"
                }`}
              >
                {answer.supported ? `Intent: ${answer.intent}` : "Unsupported"}
              </span>
              <span className="rounded border border-kb-border bg-kb-surface px-1.5 py-0.5 font-semibold text-kb-muted">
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
            <p className="text-[13px] font-medium leading-relaxed text-kb-text">
              {answer.answer}
            </p>
          </div>
        )}

        {history.length > 1 && (
          <div className="border-t border-kb-border pt-3">
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-kb-muted">
              Previous Questions
            </p>
            <ul className="space-y-1.5">
              {history.slice(1, 5).map((item) => (
                <li
                  key={item.id}
                  className="rounded-lg border border-kb-border bg-kb-inset px-3 py-2 text-xs"
                >
                  <p className="font-semibold text-kb-text">{item.question}</p>
                  <p className="mt-0.5 text-kb-muted">{item.answer}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
