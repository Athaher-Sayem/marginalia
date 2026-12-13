/** Shared text normalisation used by the seeder, the cache and the evaluator. */

const TYPO_FIXES: [RegExp, string][] = [
  [/\bunsuperv\w*/gi, "unsupervised"],
  [/\bsupervized\b/gi, "supervised"],
  [/\bsupervisd\b/gi, "supervised"],
];

function correctTypos(input: string): string {
  return TYPO_FIXES.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    input,
  );
}

export function normalizeQuestion(input: string): string {
  return correctTypos(input)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function collapseWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
  "of", "to", "in", "on", "for", "with", "and", "or", "as", "at", "by",
  "from", "that", "this", "these", "those", "it", "its", "can", "could",
  "do", "does", "did", "what", "which", "who", "how", "why", "when",
  "where", "explain", "define", "describe", "tell", "me", "about", "please",
  "give", "list", "simple", "simply", "work", "works", "working",
  "you", "your", "i", "we", "our",
]);

/**
 * Words that carry no retrieval signal in this corpus: every cached question
 * and every section is about machine learning, so they would only dilute the
 * coverage score.
 */
const MATCH_STOPWORDS = new Set([
  ...STOPWORDS,
  "machine", "learning", "ml",
  "meaning", "definition",
  "use", "used", "uses", "using",
  "some", "name", "named",
]);

/** Significant terms for cache scoring. */
export function matchTerms(input: string): string[] {
  return normalizeQuestion(input)
    .split(" ")
    .filter((word) => word.length > 1 && !MATCH_STOPWORDS.has(word));
}

/** Significant terms, used for the Wikipedia relevance check. */
export function significantTerms(input: string): string[] {
  return normalizeQuestion(input)
    .split(" ")
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
}
