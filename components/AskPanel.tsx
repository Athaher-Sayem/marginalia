"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import type { AskResponse } from "@/lib/types";
import { AnswerView } from "./AnswerView";
import { SourcePanel } from "./SourcePanel";

type Example = { question: string; answer: string };
type Status = "idle" | "loading" | "ready" | "error";

type Props = { examples: Example[] };

function sessionId(): string {
  try {
    const key = "marginalia.session";
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.localStorage.setItem(key, created);
    return created;
  } catch {
    return `anon-${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function AskPanel({ examples }: Props) {
  const [question, setQuestion] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<AskResponse | null>(null);
  const [error, setError] = useState("");
  const [selectedCitation, setSelectedCitation] = useState<number | null>(null);
  const [mobileSourcesOpen, setMobileSourcesOpen] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const lastQuestionRef = useRef("");

  useEffect(() => {
    if (status !== "ready" && status !== "error") return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    answerRef.current?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "nearest",
    });
  }, [status]);

  function resize(element: HTMLTextAreaElement) {
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 144)}px`;
  }

  async function ask(raw: string) {
    const cleaned = raw.trim().replace(/\s+/g, " ");
    if (cleaned.length < 3 || cleaned.length > 300 || status === "loading") return;

    lastQuestionRef.current = cleaned;
    setQuestion(cleaned);
    setStatus("loading");
    setResult(null);
    setError("");
    setSelectedCitation(null);
    setMobileSourcesOpen(false);

    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: cleaned, sessionId: sessionId() }),
      });
      const data = (await response.json().catch(() => ({}))) as Partial<AskResponse> & {
        error?: string;
      };

      if (!response.ok) {
        setError(data.error ?? "The reading companion is unavailable right now.");
        setStatus("error");
        return;
      }

      setResult(data as AskResponse);
      setStatus("ready");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setStatus("error");
    }
  }

  function retry() {
    if (lastQuestionRef.current) {
      void ask(lastQuestionRef.current);
    } else {
      inputRef.current?.focus();
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(question);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void ask(question);
    }
  }

  function askExample(value: string) {
    setQuestion(value);
    inputRef.current?.focus();
    void ask(value);
  }

  function selectCitation(number: number) {
    setSelectedCitation(number);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = reduceMotion ? "auto" : "smooth";
    const isMobile = window.matchMedia("(max-width: 999px)").matches;

    if (isMobile) {
      setMobileSourcesOpen(true);
      window.setTimeout(() => {
        document
          .getElementById(`source-mobile-${number}`)
          ?.scrollIntoView({ behavior, block: "nearest" });
      }, 80);
    } else {
      document
        .getElementById(`source-desktop-${number}`)
        ?.scrollIntoView({ behavior, block: "nearest" });
    }
  }

  const sourceStatus =
    status === "loading"
      ? "loading"
      : status === "error"
        ? "error"
        : status === "ready"
          ? "ready"
          : "idle";

  return (
    <>
      <div className="workspace">
        <div className="workspace-main">
          <form className="ask" onSubmit={onSubmit} aria-busy={status === "loading"}>
            <label className="sr-only" htmlFor="question">
              Ask a question about your PDFs
            </label>
            <textarea
              ref={inputRef}
              id="question"
              name="question"
              rows={1}
              maxLength={300}
              value={question}
              placeholder="Ask a question about your PDFs..."
              onChange={(event) => {
                setQuestion(event.target.value);
                resize(event.currentTarget);
              }}
              onKeyDown={onKeyDown}
              disabled={status === "loading"}
              aria-describedby="ask-hint"
            />
            <button
              type="submit"
              className="ask-submit"
              aria-label="Ask this question"
              disabled={status === "loading" || question.trim().length < 3}
            >
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M4 10h11M10.5 5l5 5-5 5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </form>
          <p className="hint" id="ask-hint">
            Enter to ask
          </p>

          <div className="answer-area" ref={answerRef} aria-live="polite">
            {status === "idle" && (
              <p className="answer-idle">
                Answers appear here, beside the passages that support them.
              </p>
            )}

            {status === "loading" && (
              <div className="answer-loading" role="status">
                <span className="reading">
                  Reading the notes
                  <span className="reading-dots" aria-hidden="true">
                    <i>.</i>
                    <i>.</i>
                    <i>.</i>
                  </span>
                </span>
                <div className="answer-skeleton" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}

            {status === "error" && (
              <div className="answer-error" role="alert">
                <p className="answer-error-title">Could not answer</p>
                <p className="answer-error-text">{error}</p>
                <button type="button" className="retry-button" onClick={retry}>
                  Try again
                </button>
              </div>
            )}

            {status === "ready" && result && (
              <AnswerView
                result={result}
                selectedCitation={selectedCitation}
                onSelectCitation={selectCitation}
              />
            )}
          </div>
        </div>

        <aside className="source-aside" aria-label="Retrieved PDF sources">
          <SourcePanel
            status={sourceStatus}
            result={result}
            selectedCitation={selectedCitation}
            onSelectCitation={selectCitation}
            variant="desktop"
          />
        </aside>

        <details
          className="source-mobile"
          open={mobileSourcesOpen}
          onToggle={(event) => setMobileSourcesOpen(event.currentTarget.open)}
        >
          <summary>
            <span>Sources</span>
            <span className="source-summary-count">
              {result ? result.citations.length + (result.outsideSource ? 1 : 0) : ""}
            </span>
          </summary>
          <SourcePanel
            status={sourceStatus}
            result={result}
            selectedCitation={selectedCitation}
            onSelectCitation={selectCitation}
            variant="mobile"
          />
        </details>
      </div>

      <section className="suggestions" aria-label="Suggested questions">
        <p className="suggestions-title">A few questions to begin with.</p>
        <div className="suggestion-list">
          {examples.map((example) => (
            <article className="suggestion" key={example.question}>
              <div>
                <h3>{example.question}</h3>
                <p>{example.answer}</p>
              </div>
              <button
                type="button"
                className="ask-this"
                onClick={() => askExample(example.question)}
                aria-label={`Ask: ${example.question}`}
              >
                Ask
              </button>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
