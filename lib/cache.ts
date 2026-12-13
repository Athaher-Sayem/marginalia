import type postgres from "postgres";
import { matchTerms, normalizeQuestion } from "./normalize";
import type { CacheHit } from "./types";

type Sql = ReturnType<typeof postgres>;

type CacheRow = {
  id: number;
  question: string;
  answer: string;
  citations: CacheHit["citations"];
  is_canonical: boolean;
  score: number;
};

export async function lookupCache(sql: Sql, question: string): Promise<CacheHit | null> {
  const minScore = Number(process.env.CACHE_MIN_SCORE ?? 0.55);
  const rows = await sql<CacheRow[]>`
    select id, question, answer, citations, is_canonical, score
    from match_cache(
      ${normalizeQuestion(question)},
      ${question},
      ${matchTerms(question)},
      ${minScore}
    )
  `;

  const row = rows[0];
  if (!row) return null;

  let citations: CacheHit["citations"] = [];
  try {
    citations =
      typeof row.citations === "string"
        ? (JSON.parse(row.citations) as CacheHit["citations"])
        : (row.citations ?? []);
  } catch (error) {
    console.error("could not parse cached citations", error);
  }

  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    citations: Array.isArray(citations) ? citations : [],
    score: row.score,
  };
}
