import type { ReactNode } from "react";

type Props = {
  text: string;
  maxCitations: number;
  selectedCitation: number | null;
  onSelectCitation: (number: number) => void;
};

const TOKEN = /(\[\d+\]|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;

/**
 * Renders plain text with [1] citation buttons plus inline **bold**,
 * *italic* and `code`. Invalid markers are never shown.
 */
export function CitationText({
  text,
  maxCitations,
  selectedCitation,
  onSelectCitation,
}: Props) {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  for (const match of text.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      nodes.push(text.slice(lastIndex, index));
    }

    const token = match[0];

    if (token.startsWith("[")) {
      const number = Number(token.slice(1, -1));
      if (number >= 1 && number <= maxCitations) {
        const selected = number === selectedCitation;
        nodes.push(
          <button
            key={`citation-${key++}`}
            type="button"
            className={`citation${selected ? " is-selected" : ""}`}
            aria-label={`Open source ${number}`}
            aria-pressed={selected}
            onClick={(event) => {
              event.stopPropagation();
              onSelectCitation(number);
            }}
          >
            {number}
          </button>,
        );
      }
    } else if (token.startsWith("**")) {
      nodes.push(<strong key={`strong-${key++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      nodes.push(<code key={`code-${key++}`}>{token.slice(1, -1)}</code>);
    } else {
      nodes.push(<em key={`em-${key++}`}>{token.slice(1, -1)}</em>);
    }

    lastIndex = index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return <>{nodes}</>;
}
