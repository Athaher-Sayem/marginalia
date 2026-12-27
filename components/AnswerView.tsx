import type { AnswerBlock, AskResponse } from "@/lib/types";
import { CitationText } from "./CitationText";

type Props = {
  result: AskResponse;
  selectedCitation: number | null;
  onSelectCitation: (number: number) => void;
};

const PROVENANCE: Record<
  AskResponse["route"],
  { label: string; detail?: string; tone: "pdf" | "outside" | "offtopic" }
> = {
  pdf: { label: "From your PDFs", tone: "pdf" },
  wiki: { label: "Outside the PDFs", detail: "Wikipedia", tone: "outside" },
  model: { label: "Outside the PDFs", detail: "general knowledge", tone: "outside" },
  offtopic: { label: "Not answered", tone: "offtopic" },
  not_found: { label: "Not in your PDF", tone: "outside" },
};

export function AnswerView({ result, selectedCitation, onSelectCitation }: Props) {
  const provenance = PROVENANCE[result.route];
  const maxCitations = result.citations.length;

  const text = (value: string) => (
    <CitationText
      text={value}
      maxCitations={maxCitations}
      selectedCitation={selectedCitation}
      onSelectCitation={onSelectCitation}
    />
  );

  function block(entry: AnswerBlock, index: number) {
    return (
      <section className="block" key={`${entry.kind}-${index}`}>
        {entry.heading && <h3 className="block-heading">{entry.heading}</h3>}

        {entry.kind === "points" && (
          <ul className="points">
            {entry.items.map((item, itemIndex) => (
              <li key={itemIndex}>{text(item)}</li>
            ))}
          </ul>
        )}

        {entry.kind === "steps" && (
          <ol className="steps">
            {entry.items.map((item, itemIndex) => (
              <li key={itemIndex}>{text(item)}</li>
            ))}
          </ol>
        )}

        {entry.kind === "text" && <p className="block-text">{text(entry.text)}</p>}

        {entry.kind === "table" && (
          <div className="table-wrap">
            <table aria-label={entry.heading ?? "Comparison"}>
              <thead>
                <tr>
                  {entry.columns.map((column, columnIndex) => (
                    <th key={columnIndex} scope="col">
                      {text(column)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entry.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex}>{text(cell)}</td>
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

  return (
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

      <p className="answer-summary">{text(result.answer.summary)}</p>

      <div className="answer-blocks">
        {result.answer.blocks.map((entry, index) => block(entry, index))}
      </div>

      {result.answer.note && (
        <p className="answer-note">{text(result.answer.note)}</p>
      )}
    </article>
  );
}
