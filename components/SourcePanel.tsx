import { UPLOAD_SLUG } from "@/lib/document";
import type { AskResponse, Citation, OutsideSource } from "@/lib/types";

export type OwnPdf = { title: string; url: string; pageCount: number; lastPage: number };

type SourceStatus = "idle" | "loading" | "ready" | "error";

type Props = {
  status: SourceStatus;
  result: AskResponse | null;
  selectedCitation: number | null;
  onSelectCitation: (number: number) => void;
  variant: "desktop" | "mobile";
  ownPdf: OwnPdf | null;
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

function GlobeIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      className="doc-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.1" />
      <path
        d="M2.25 8h11.5M8 2.25c2.3 2.2 2.3 9.3 0 11.5M8 2.25c-2.3 2.2-2.3 9.3 0 11.5"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function documentFor(slug: string, ownPdf: OwnPdf | null) {
  if (slug === UPLOAD_SLUG) return ownPdf ? { title: ownPdf.title, file: ownPdf.url } : undefined;
  return DOCUMENTS.find((document) => document.slug === slug);
}

function pageLabel(citation: Citation): string {
  if (citation.pageEnd && citation.pageEnd !== citation.page) {
    return `pp. ${citation.page}–${citation.pageEnd}`;
  }
  return `p. ${citation.page}`;
}

function pdfHref(citation: Citation, ownPdf: OwnPdf | null): string | null {
  const document = documentFor(citation.document, ownPdf);
  if (!document) return null;
  return `${document.file}#page=${citation.page}`;
}

function SourceCard({
  citation,
  number,
  selected,
  onSelect,
  variant,
  ownPdf,
}: {
  citation: Citation;
  number: number;
  selected: boolean;
  onSelect: (number: number) => void;
  variant: "desktop" | "mobile";
  ownPdf: OwnPdf | null;
}) {
  const href = pdfHref(citation, ownPdf);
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
        <span>{documentFor(citation.document, ownPdf)?.title ?? "PDF document"}</span>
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

function ExternalSourceCard({ source }: { source: OutsideSource }) {
  return (
    <article className="source-card source-external">
      <div className="source-card-top">
        <span className="source-index source-index-static">External source</span>
        <span className="source-provider">Wikipedia</span>
      </div>

      <h3 className="source-heading">{source.title}</h3>

      <p className="source-meta">
        <GlobeIcon />
        <span>Wikipedia</span>
        <span aria-hidden="true">·</span>
        <span>outside the PDFs</span>
      </p>

      <blockquote className="source-quote">{source.excerpt}</blockquote>

      <a className="source-open" href={source.url} target="_blank" rel="noreferrer">
        Read on Wikipedia
      </a>
    </article>
  );
}

export function SourcePanel({
  status,
  result,
  selectedCitation,
  onSelectCitation,
  variant,
  ownPdf,
}: Props) {
  const citations = result?.citations ?? [];
  const count = citations.length;
  const external = result?.outsideSource;

  const library = ownPdf
    ? [{ slug: UPLOAD_SLUG, title: ownPdf.title, pages: ownPdf.pageCount }]
    : DOCUMENTS;
  let countLabel = ownPdf ? "Your PDF" : `${DOCUMENTS.length} PDFs available`;
  if (status === "loading") countLabel = "Retrieving passages…";
  else if (status === "error") countLabel = "Unavailable";
  else if (status === "ready") {
    if (count > 0) {
      countLabel = `${count} passage${count === 1 ? "" : "s"} found`;
    } else if (external) {
      countLabel = "1 external source";
    } else if (result?.route === "model") {
      countLabel = "No external source";
    } else if (result?.route === "offtopic") {
      countLabel = "No sources";
    } else {
      countLabel = "No PDF passages";
    }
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
            {library.map((document) => (
              <li key={document.slug}>
                <DocIcon size={15} />
                <div>
                  <span>{document.title}</span>
                  <small>{document.pages} page{document.pages === 1 ? "" : "s"} · PDF</small>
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
              ownPdf={ownPdf}
            />
          ))}
        </div>
      )}

      {status === "ready" && count === 0 && external && (
        <div className="source-list source-list-external">
          <ExternalSourceCard source={external} />
        </div>
      )}

      {status === "ready" && count === 0 && !external && result?.route === "wiki" && (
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
          <strong>No external source found</strong>
          <p>No matching Wikipedia article was found for this question.</p>
          <p>This answer comes from general knowledge, not from your PDFs.</p>
        </div>
      )}

      {status === "ready" && result?.route === "not_found" && (
        <div className="source-empty">
          <strong>Not in your PDF</strong>
          <p>The document does not answer this question, so there is nothing to quote.</p>
        </div>
      )}

      {status === "ready" && count === 0 && result?.route === "offtopic" && (
        <div className="source-empty">
          <strong>No sources</strong>
          <p>This question could not be answered, so no passages were retrieved.</p>
        </div>
      )}
    </section>
  );
}
