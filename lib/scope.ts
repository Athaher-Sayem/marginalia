import type postgres from "postgres";
import { HttpError } from "./errors";
import type { SectionMatch } from "./types";

type Sql = ReturnType<typeof postgres>;

export const EMBEDDING_DIMENSIONS = 4096;
export const DEFAULT_SCOPE_THRESHOLD = 0.44;

/** Read at call time so scripts and the server both honour the environment. */
export function scopeThreshold(): number {
  return Number(process.env.SCOPE_THRESHOLD ?? DEFAULT_SCOPE_THRESHOLD);
}

export function vectorLiteral(vector: number[]): string {
  if (vector.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`Expected ${EMBEDDING_DIMENSIONS} embedding dimensions, got ${vector.length}`);
  }
  for (const value of vector) {
    if (!Number.isFinite(value)) {
      throw new Error("Embedding contains a non-finite value");
    }
  }
  return `[${vector.join(",")}]`;
}

type SectionRow = {
  id: number;
  document_slug: string;
  document_title: string;
  heading: string;
  page_start: number;
  page_end: number;
  content: string;
  score: number;
};

/**
 * Exact cosine scan over the 16 sections. The full 4096-dimension vectors
 * exceed pgvector's 2000-dimension index limit, and 16 rows do not need one.
 */
export async function rankSections(
  sql: Sql,
  embedding: number[],
): Promise<SectionMatch[]> {
  const literal = vectorLiteral(embedding);

  const rows = await sql<SectionRow[]>`
    select
      c.id,
      d.slug as document_slug,
      d.title as document_title,
      c.heading,
      c.page_start,
      c.page_end,
      c.content,
      1 - (c.embedding <=> ${literal}::vector) as score
    from chunks c
    join documents d on d.id = c.document_id
    where c.embedding is not null
    order by c.embedding <=> ${literal}::vector asc
  `;

  if (rows.length === 0) {
    throw new HttpError(503, "The notes are still being indexed. Please try again shortly.");
  }

  return rows.map(toSection);
}

/** Used when the embedding service is unavailable: every section, in order. */
export async function loadSections(sql: Sql): Promise<SectionMatch[]> {
  const rows = await sql<SectionRow[]>`
    select
      c.id,
      d.slug as document_slug,
      d.title as document_title,
      c.heading,
      c.page_start,
      c.page_end,
      c.content,
      0::float as score
    from chunks c
    join documents d on d.id = c.document_id
    order by c.id asc
  `;

  if (rows.length === 0) {
    throw new HttpError(503, "The notes are not available yet. Please try again shortly.");
  }

  return rows.map(toSection);
}

function toSection(row: SectionRow): SectionMatch {
  return {
    id: row.id,
    documentSlug: row.document_slug,
    documentTitle: row.document_title,
    heading: row.heading,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    content: row.content,
    score: Number(row.score),
  };
}
