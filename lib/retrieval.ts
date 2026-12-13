import type postgres from "postgres";
import { matchTerms } from "./normalize";
import type { RetrievedChunk } from "./types";

type Sql = ReturnType<typeof postgres>;

type ChunkRow = {
  id: number;
  document_slug: string;
  document_title: string;
  heading: string;
  page_start: number;
  page_end: number;
  content: string;
  rank: number;
};

/**
 * Trigram similarity cannot see negation prefixes, so the document family is
 * also checked explicitly. "unsupervised" never leaks into a supervised answer.
 */
export function applyPolarity(question: string, rows: RetrievedChunk[]): RetrievedChunk[] {
  const hasUnsupervised = /\bunsupervised\b/i.test(question);
  const hasSupervised = /\bsupervised\b/i.test(question);

  let filtered = rows;
  if (hasUnsupervised && !hasSupervised) {
    const subset = filtered.filter((row) => row.documentSlug.includes("unsupervised"));
    if (subset.length > 0) filtered = subset;
  } else if (hasSupervised && !hasUnsupervised) {
    const subset = filtered.filter(
      (row) => row.documentSlug.includes("supervised") && !row.documentSlug.includes("unsupervised"),
    );
    if (subset.length > 0) filtered = subset;
  }

  const hasDisadvantages = /\bdisadvantages?\b/i.test(question);
  const hasAdvantages = /\badvantages?\b/i.test(question);
  if (hasDisadvantages && !hasAdvantages) {
    const subset = filtered.filter((row) => /disadvantages?/i.test(row.heading));
    if (subset.length > 0) filtered = subset;
  } else if (hasAdvantages && !hasDisadvantages) {
    const subset = filtered.filter((row) => /advantages?/i.test(row.heading));
    if (subset.length > 0) filtered = subset;
  }

  return filtered;
}

/** Abbreviations the PDFs spell out in full. */
const EXPANSIONS: [RegExp, string][] = [
  [/\bknn\b/i, "K-nearest neighbors"],
  [/\bsvm\b/i, "Support Vector Machine"],
  [/\bpca\b/i, "Principal Component Analysis"],
  [/\bnmf\b/i, "Non-negative Matrix Factorization"],
  [/\blle\b/i, "Locally Linear Embedding"],
  [/\bdbscan\b/i, "Density-Based Clustering"],
  [/\bfp[-\s]?growth\b/i, "FP-Growth"],
];

export function expandQuery(question: string): string {
  const extras = EXPANSIONS.filter(([pattern]) => pattern.test(question)).map(([, term]) => term);
  return extras.length > 0 ? `${question} ${extras.join(" ")}` : question;
}

export async function retrieveChunks(
  sql: Sql,
  question: string,
  limit = 3,
): Promise<RetrievedChunk[]> {
  const query = expandQuery(question);
  const fetchLimit = Math.max(limit * 2, 6);

  let rows = await sql<ChunkRow[]>`
    select id, document_slug, document_title, heading, page_start, page_end, content, rank
    from search_chunks(${query}, ${fetchLimit})
  `;

  // Full-text search is AND by default. When a single word is missing
  // ("percentage" in "what percentage of data is used for training?"),
  // fall back to any-term ranking over the significant words.
  if (rows.length === 0) {
    const terms = matchTerms(question);
    if (terms.length > 0) {
      rows = await sql<ChunkRow[]>`
        select id, document_slug, document_title, heading, page_start, page_end, content, rank
        from search_chunks_any(${terms}, ${fetchLimit})
      `;
    }
  }

  const mapped: RetrievedChunk[] = rows.map((row) => ({
    id: row.id,
    documentSlug: row.document_slug,
    documentTitle: row.document_title,
    heading: row.heading,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    content: row.content,
    rank: row.rank,
  }));

  return applyPolarity(question, mapped).slice(0, limit);
}

/** A compact source passage for the citation panel, always an exact prefix. */
export function excerpt(content: string, maxLength = 320): string {
  if (content.length <= maxLength) return content;
  const cut = content.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > 120 ? lastSpace : maxLength).trimEnd()}…`;
}
