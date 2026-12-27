"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import type { UploadedDocument } from "@/lib/document";
import { readPdf } from "@/lib/read-pdf";
import type { AskResponse } from "@/lib/types";
import { AnswerView } from "./AnswerView";
import { SourcePanel, type OwnPdf } from "./SourcePanel";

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

  const [ownPdf, setOwnPdf] = useState<(OwnPdf & { document: UploadedDocument }) | null>(null);
  const [pdfStatus, setPdfStatus] = useState<"idle" | "reading">("idle");
  const [pdfError, setPdfError] = useState("");

  const fileRef = useRef<HTMLInputElement>(null);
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

  // The address of the opened PDF belongs to this page; free it when it is replaced.
  useEffect(() => {
    const url = ownPdf?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [ownPdf]);

  function clearAnswer() {
    setStatus("idle");
    setResult(null);
    setError("");
    setSelectedCitation(null);
    setMobileSourcesOpen(false);
    lastQuestionRef.current = "";
  }

  async function choosePdf(file: File | undefined) {
    if (!file || pdfStatus === "reading") return;
    setPdfStatus("reading");
    setPdfError("");
    try {
      const { title, pages, lastPage, pageCount } = await readPdf(file);
      setOwnPdf({
        title,
        pageCount,
        lastPage,
        url: URL.createObjectURL(new Blob([file], { type: "application/pdf" })),
        document: { title, pages },
      });
      clearAnswer();
      setQuestion("");
      window.setTimeout(() => inputRef.current?.focus(), 0);
    } catch (reason) {
      setPdfError(reason instanceof Error ? reason.message : "This PDF could not be read.");
    } finally {
      setPdfStatus("idle");
      // Lets the visitor choose the same file again.
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function backToNotes() {
    setOwnPdf(null);
    setPdfError("");
    setQuestion("");
    clearAnswer();
  }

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
        body: JSON.stringify({
          question: cleaned,
          sessionId: sessionId(),
          ...(ownPdf ? { document: ownPdf.document } : {}),
        }),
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
              {ownPdf ? `Ask a question about ${ownPdf.title}` : "Ask a question about the notes"}
            </label>
            <textarea
              ref={inputRef}
              id="question"
              name="question"
              rows={1}
              maxLength={300}
              value={question}
              placeholder={ownPdf ? "Ask a question about your PDF..." : "Ask a question about the notes..."}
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

          <div className="own-pdf">
            <input
              ref={fileRef}
              id="own-pdf"
              className="sr-only"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => void choosePdf(event.target.files?.[0])}
              disabled={pdfStatus === "reading" || status === "loading"}
              aria-describedby="own-pdf-note"
            />
            <div className="own-pdf-row">
              {ownPdf && <strong className="own-pdf-title">{ownPdf.title}</strong>}
              <label htmlFor="own-pdf" className="own-pdf-choose">
                {pdfStatus === "reading"
                  ? "Reading the PDF…"
                  : ownPdf
                    ? "Choose another PDF"
                    : "Ask your own PDF"}
              </label>
              {ownPdf && (
                <button
                  type="button"
                  className="own-pdf-back"
                  onClick={backToNotes}
                  disabled={status === "loading"}
                >
                  Back to the notes
                </button>
              )}
            </div>
            {ownPdf && ownPdf.lastPage < ownPdf.pageCount && (
              <p className="own-pdf-limit">
                This PDF is long. Answers use pages 1 to {ownPdf.lastPage} of {ownPdf.pageCount}.
              </p>
            )}
            <p className="own-pdf-note" id="own-pdf-note">
              Your file stays on this device. Its text is sent to the AI service with each question
              and is not saved here.
            </p>
            {pdfError && (
              <p className="own-pdf-error" role="alert">
                {pdfError}
              </p>
            )}
          </div>

          <div className="answer-area" ref={answerRef} aria-live="polite">
            {status === "idle" && (
              <p className="answer-idle">
                Answers appear here, beside the passages that support them.
              </p>
            )}

            {status === "loading" && (
              <div className="answer-loading" role="status">
                <span className="reading">
                  {ownPdf ? "Reading your PDF" : "Reading the notes"}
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
            ownPdf={ownPdf}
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
            ownPdf={ownPdf}
          />
        </details>
      </div>

      {!ownPdf && (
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
      )}
    </>
  );
}
