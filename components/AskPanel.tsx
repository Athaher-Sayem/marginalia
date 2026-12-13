"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { AskResponse, Citation } from "@/lib/types";

type Example = { question: string; answer: string };
type Status = "idle" | "loading" | "ready" | "error";

type Props = { examples: Example[] };

const BADGES: Record<
  AskResponse["route"],
  { label: string; detail?: string; tone: "sage" | "amber" | "neutral" }
> = {
  cache: { label: "From your PDFs", detail: "cached", tone: "sage" },
  pdf: { label: "From your PDFs", tone: "sage" },
  wiki: { label: "Outside the PDFs", detail: "Wikipedia", tone: "amber" },
  model: { label: "Outside the PDFs", detail: "general knowledge", tone: "amber" },
  offtopic: { label: "Outside scope", tone: "neutral" },
};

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

function documentLabel(slug: string): string {
  return slug.includes("unsupervised") ? "Unsupervised" : "Supervised";
}

function pageLabel(citation: Citation): string {
  if (citation.pageEnd && citation.pageEnd !== citation.page) {
    return `pages ${citation.page}–${citation.pageEnd}`;
  }
  return `page ${citation.page}`;
}

function metaLabel(meta: AskResponse["meta"]): string {
  if (meta.cached) return "Instant · 0 tokens";
  const seconds = (meta.latencyMs / 1000).toFixed(1);
  const tokens = meta.tokensIn + meta.tokensOut;
  return `${tokens.toLocaleString()} tokens · ${seconds}s`;
}

export function AskPanel({ examples }: Props) {
  const [question, setQuestion] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<AskResponse | null>(null);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status !== "ready" && status !== "error") return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultRef.current?.scrollIntoView({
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

    setQuestion(cleaned);
    setStatus("loading");
    setResult(null);
    setError("");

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

  const badge = result ? BADGES[result.route] : null;

  return (
    <>
      <form className="ask" onSubmit={onSubmit} aria-busy={status === "loading"}>
        <label className="sr-only" htmlFor="question">
          Ask a question about the two machine learning PDFs
        </label>
        <textarea
          ref={inputRef}
          id="question"
          name="question"
          rows={1}
          maxLength={300}
          value={question}
          placeholder="What is the difference between supervised and unsupervised learning?"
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
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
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
        Enter to ask · Shift + Enter for a new line · 20 questions an hour
      </p>

      <div className="result" ref={resultRef} aria-live="polite">
        {status === "loading" && (
          <div className="answer-card loading-card" role="status">
            <span className="badge tone-neutral">Reading the notes</span>
            <div className="skeleton" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="answer-card error-card" role="alert">
            <span className="badge tone-neutral">Not available</span>
            <p className="answer-text">{error}</p>
          </div>
        )}

        {status === "ready" && result && badge && (
          <article className="answer-card">
            <div className="answer-top">
              <span className={`badge tone-${badge.tone}`}>
                {badge.label}
                {badge.detail && <span className="badge-detail">· {badge.detail}</span>}
              </span>
              <span className="answer-meta">{metaLabel(result.meta)}</span>
            </div>

            <p className="answer-text">{result.answer}</p>

            {result.sourceUrl && (
              <a className="source-link" href={result.sourceUrl} target="_blank" rel="noreferrer">
                Read the Wikipedia source <span aria-hidden="true">↗</span>
              </a>
            )}

            {result.citations.length > 0 && (
              <details className="citations">
                <summary>
                  <span>
                    {result.citations.length} source passage
                    {result.citations.length === 1 ? "" : "s"}
                  </span>
                  <span className="chev" aria-hidden="true">
                    ⌄
                  </span>
                </summary>
                <ul>
                  {result.citations.map((citation, index) => (
                    <li key={`${citation.heading}-${index}`}>
                      <div className="cite-head">
                        <span>{documentLabel(citation.document)}</span>
                        <span>{pageLabel(citation)}</span>
                      </div>
                      <p className="cite-heading">{citation.heading}</p>
                      <blockquote>{citation.quote}</blockquote>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {result.route === "cache" && (
              <p className="footnote">
                Served from the pre-built answer cache — no model tokens were spent.
              </p>
            )}
            {result.route === "model" && (
              <p className="footnote">
                No suitable Wikipedia article was found, so this comes from general knowledge.
              </p>
            )}
            {result.route === "offtopic" && (
              <p className="footnote">
                This reading companion only answers questions about machine learning.
              </p>
            )}
          </article>
        )}
      </div>

      <div className="section-label" aria-hidden="true">
        Try one
      </div>
      <div className="examples">
        {examples.map((example, index) => (
          <article className="example" key={example.question}>
            <span className="example-index">{String(index + 1).padStart(2, "0")}</span>
            <h2>{example.question}</h2>
            <p>{example.answer}</p>
            <button type="button" className="ask-this" onClick={() => askExample(example.question)}>
              Ask this <span aria-hidden="true">→</span>
            </button>
          </article>
        ))}
      </div>
    </>
  );
}
