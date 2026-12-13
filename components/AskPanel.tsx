"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type {
  AnswerBlock,
  AskResponse,
  Citation,
} from "@/lib/types";

type Example = { question: string; answer: string };
type Status = "idle" | "loading" | "ready" | "error";

type Props = { examples: Example[] };

const PROVENANCE: Record<
  AskResponse["route"],
  { label: string; detail?: string; tone: "sage" | "amber" | "neutral" }
> = {
  pdf: { label: "From your PDFs", tone: "sage" },
  wiki: { label: "Outside the PDFs", detail: "Wikipedia", tone: "amber" },
  model: { label: "Outside the PDFs", detail: "general knowledge", tone: "amber" },
  offtopic: { label: "Not covered by the PDFs", tone: "neutral" },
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

function pageLabel(citation: Citation): string {
  if (citation.pageEnd && citation.pageEnd !== citation.page) {
    return `pp. ${citation.page}–${citation.pageEnd}`;
  }
  return `p. ${citation.page}`;
}

function BlockView({ block }: { block: AnswerBlock }) {
  return (
    <section className="block">
      {block.heading && <h3 className="block-heading">{block.heading}</h3>}

      {block.kind === "points" && (
        <ul className="points">
          {block.items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      )}

      {block.kind === "steps" && (
        <ol className="steps">
          {block.items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ol>
      )}

      {block.kind === "text" && <p className="block-text">{block.text}</p>}

      {block.kind === "table" && (
        <div className="table-wrap">
          <table aria-label={block.heading ?? "Comparison"}>
            <thead>
              <tr>
                {block.columns.map((column, index) => (
                  <th key={index} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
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

  const provenance = result ? PROVENANCE[result.route] : null;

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
          placeholder="Ask about supervised or unsupervised learning"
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

      <div className="result" ref={resultRef} aria-live="polite">
        {status === "loading" && (
          <div className="reading" role="status">
            <span>Reading the notes</span>
            <span className="reading-dots" aria-hidden="true">
              <i>.</i>
              <i>.</i>
              <i>.</i>
            </span>
          </div>
        )}

        {status === "error" && (
          <div className="notice" role="alert">
            <p className="notice-label">Could not answer</p>
            <p className="notice-text">{error}</p>
          </div>
        )}

        {status === "ready" && result && provenance && (
          <article className="answer">
            <div className={`provenance tone-${provenance.tone}`}>
              <span className="provenance-dot" aria-hidden="true" />
              <span>{provenance.label}</span>
              {provenance.detail && result.route === "wiki" && result.sourceUrl ? (
                <a
                  className="provenance-link"
                  href={result.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {provenance.detail}
                </a>
              ) : provenance.detail ? (
                <span className="provenance-detail">{provenance.detail}</span>
              ) : null}
            </div>

            <p className="answer-text">{result.answer.summary}</p>

            <div className="blocks">
              {result.answer.blocks.map((block, index) => (
                <BlockView key={index} block={block} />
              ))}
            </div>

            {result.answer.note && <p className="answer-note">{result.answer.note}</p>}

            {result.citations.length > 0 && (
              <details className="sources">
                <summary>
                  {result.citations.length} source passage
                  {result.citations.length === 1 ? "" : "s"}
                </summary>
                <ul>
                  {result.citations.map((citation, index) => (
                    <li key={`${citation.heading}-${index}`}>
                      <span className="cite-page">{pageLabel(citation)}</span>
                      <div>
                        <p className="cite-heading">{citation.heading}</p>
                        <blockquote>{citation.quote}</blockquote>
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </article>
        )}
      </div>

      <section className="examples-section" aria-label="Example questions">
        <p className="examples-intro">A few questions to begin with.</p>
        <div className="examples">
          {examples.map((example) => (
            <article className="example" key={example.question}>
              <div className="example-copy">
                <h2>{example.question}</h2>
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
