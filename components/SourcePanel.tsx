import type { AskResponse, Citation } from "@/lib/types";

type SourceStatus = "idle" | "loading" | "ready" | "error";

type Props = {
  status: SourceStatus;
  result: AskResponse | null;
  selectedCitation: number | null;
  onSelectCitation: (number: number) => void;
  variant: "desktop" | "mobile";
};

const DOCUMENTS = [
  {
    slug: "supervised-machine-learning",
    title: "Supervised Machine Learning",
    file: "/pdfs/supervised-machine-learning.pdf",
    pages: 4,
  },
  {
    slug: "unsupervised-machine-learning",
    title: "Unsupervised Machine Learning",
    file: "/pdfs/unsupervised-machine-learning.pdf",
    pages: 4,
  },
];

function DocIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      className="doc-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4 1.75h5L12.5 5v9.25H4z"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path d="M9 1.75V5h3.5" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  );
}

function documentFor(slug: string) {
  return DOCUMENTS.find((document) => document.slug === slug);
}

function documentTitle(slug: string): string {
  return documentFor(slug)?.title ?? "PDF document";
}

function pageLabel(citation: Citation): string {
  if (citation.pageEnd && citation.pageEnd !== citation.page) {
    return `pp. ${citation.page}–${citation.pageEnd}`;
  }
  return `p. ${citation.page}`;
}

function pdfHref(citation: Citation): string | null {
  const document = documentFor(citation.document);
  if (!document) return null;
  return `${document.file}#page=${citation.page}`;
}

function SourceCard({
  citation,
  number,
  selected,
  onSelect,
  variant,
}: {
  citation: Citation;
  number: number;
  selected: boolean;
  onSelect: (number: number) => void;
  variant: "desktop" | "mobile";
}) {
  const href = pdfHref(citation);
  const label = `Source ${String(number).padStart(2, "0")}`;

  return (
    <article
      id={`source-${variant}-${number}`}
      className={`source-card${selected ? " is-selected" : ""}`}
      onClick={() => onSelect(number)}
      aria-current={selected ? "true" : undefined}
    >
      <div className="source-card-top">
        <button
          type="button"
          className="source-index"
          aria-pressed={selected}
          aria-label={`Select ${label.toLowerCase()}`}
          onClick={(event) => {
            event.stopPropagation();
            onSelect(number);
          }}
        >
          {label}
        </button>
        {selected && <span className="source-selected">Selected</span>}
      </div>

      <h3 className="source-heading">{citation.heading}</h3>

      <p className="source-meta">
        <DocIcon />
        <span>{documentTitle(citation.document)}</span>
        <span aria-hidden="true">·</span>
        <span>{pageLabel(citation)}</span>
      </p>

      <blockquote className="source-quote">{citation.quote}</blockquote>

      {href ? (
        <a
          className="source-open"
          href={href}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
        >
          View in PDF
        </a>
      ) : (
        <span className="source-open is-disabled">PDF unavailable</span>
      )}
    </article>
  );
}

export function SourcePanel({
  status,
  result,
  selectedCitation,
  onSelectCitation,
  variant,
}: Props) {
  const citations = result?.citations ?? [];
  const count = citations.length;

  let countLabel = `${DOCUMENTS.length} PDFs available`;
  if (status === "loading") countLabel = "Retrieving passages…";
  else if (status === "error") countLabel = "Unavailable";
  else if (status === "ready") {
    countLabel =
      count > 0 ? `${count} passage${count === 1 ? "" : "s"} found` : "No PDF passages";
  }

  return (
    <section className="source-panel" aria-labelledby={`sources-heading-${variant}`}>
      <header className="source-panel-header">
        <h2 id={`sources-heading-${variant}`}>Sources</h2>
        <p className="source-count">{countLabel}</p>
      </header>

      {status === "idle" && (
        <>
          <p className="source-note">Supporting passages will appear here after you ask.</p>
          <ul className="document-list">
            {DOCUMENTS.map((document) => (
              <li key={document.slug}>
                <DocIcon size={15} />
                <div>
                  <span>{document.title}</span>
                  <small>{document.pages} pages · PDF</small>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {status === "loading" && (
        <div className="source-skeleton" aria-hidden="true">
          {[0, 1, 2].map((item) => (
            <div className="source-skeleton-card" key={item}>
              <span className="skeleton-line short" />
              <span className="skeleton-line" />
              <span className="skeleton-line medium" />
            </div>
          ))}
        </div>
      )}

      {status === "error" && (
        <div className="source-empty">
          <strong>Sources unavailable</strong>
          <p>The supporting passages could not be loaded for this request.</p>
        </div>
      )}

      {status === "ready" && count > 0 && (
        <div className="source-list">
          {citations.map((citation, index) => (
            <SourceCard
              key={`${citation.document}-${citation.page}-${index}`}
              citation={citation}
              number={index + 1}
              selected={selectedCitation === index + 1}
              onSelect={onSelectCitation}
              variant={variant}
            />
          ))}
        </div>
      )}

      {status === "ready" && count === 0 && result?.route === "wiki" && (
        <div className="source-empty">
          <strong>Outside the PDFs</strong>
          <p>This answer comes from a Wikipedia reference, not from your notes.</p>
          {result.sourceUrl && (
            <a className="source-open" href={result.sourceUrl} target="_blank" rel="noreferrer">
              Read on Wikipedia
            </a>
          )}
        </div>
      )}

      {status === "ready" && count === 0 && result?.route === "model" && (
        <div className="source-empty">
          <strong>No supporting passages</strong>
          <p>No supporting passages were retrieved for this question.</p>
          <p>This answer comes from general knowledge, not from your PDFs.</p>
        </div>
      )}

      {status === "ready" && count === 0 && result?.route === "offtopic" && (
        <div className="source-empty">
          <strong>No sources</strong>
          <p>This question sits outside the two PDFs, so no passages were retrieved.</p>
        </div>
      )}
    </section>
  );
}
