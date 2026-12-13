import { significantTerms } from "./normalize";

export type WikiSource = {
  title: string;
  extract: string;
  description?: string;
  url: string;
};

type SearchResponse = {
  query?: {
    search?: { title: string; snippet?: string }[];
  };
};

type OpenSearchResponse = [string, string[], string[], string[]];

type SummaryResponse = {
  title?: string;
  extract?: string;
  description?: string;
  type?: string;
  content_urls?: { desktop?: { page?: string } };
};

const TYPOS: [RegExp, string][] = [
  [/\bwikipidia\b/g, "wikipedia"],
  [/\bwikipidea\b/g, "wikipedia"],
  [/\bwikipeda\b/g, "wikipedia"],
  [/\bencylopedia\b/g, "encyclopedia"],
];

const REQUEST_PREFIX =
  /^(please\s+)?(tell me about|tell me|explain|define|describe|summarize|summarise|give me)\s+/;
const WHATS_PREFIX = /^what'?s\s+/;
const QUESTION_PREFIX = /^(what|who|where|when|why|how|which)\s+/;
const AUX_PREFIX = /^(is|are|was|were|does|do|did|can|could|would|should)\s+/;
const PRONOUN_PREFIX = /^(i|you|we)\s+/;
const ARTICLE_PREFIX = /^(the|a|an)\s+/;

/** Strips question filler and common typos before searching Wikipedia. */
export function cleanSearchQuery(question: string): string {
  let text = question
    .trim()
    .replace(/[?!.;,:]+$/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();

  for (const [pattern, replacement] of TYPOS) {
    text = text.replace(pattern, replacement);
  }

  text = text
    .replace(REQUEST_PREFIX, "")
    .replace(WHATS_PREFIX, "")
    .replace(QUESTION_PREFIX, "")
    .replace(AUX_PREFIX, "")
    .replace(PRONOUN_PREFIX, "")
    .replace(ARTICLE_PREFIX, "")
    .replace(/\s+/g, " ")
    .trim();

  return text || question.trim();
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

function relevance(question: string, text: string): number {
  const haystack = text.toLowerCase();
  return significantTerms(question)
    .filter((term) => term.length >= 4)
    .reduce((score, term) => {
      const singular = term.endsWith("s") && term.length > 4 ? term.slice(0, -1) : term;
      return score + (haystack.includes(term) || haystack.includes(singular) ? 1 : 0);
    }, 0);
}

function mainTerm(question: string): string | null {
  const terms = significantTerms(question);
  return terms.length > 0 ? terms[terms.length - 1]! : null;
}

function titleMatches(title: string, main: string | null): boolean {
  if (!main) return false;
  const haystack = title.toLowerCase();
  const singular = main.endsWith("s") && main.length > 4 ? main.slice(0, -1) : main;
  if (haystack.includes(main) || haystack.includes(singular)) return true;
  const prefix = main.slice(0, Math.min(4, main.length));
  return prefix.length >= 3 && haystack.includes(prefix);
}

async function fetchSummary(
  title: string,
  userAgent: string,
): Promise<WikiSource | null> {
  const response = await fetch(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}?redirect=true`,
    {
      headers: { "User-Agent": userAgent, Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
      next: { revalidate: 86400 },
    },
  );
  if (!response.ok) return null;

  const summary = (await response.json()) as SummaryResponse;
  const extract = (summary.extract ?? "").trim();
  if (!extract || summary.type === "disambiguation") return null;

  return {
    title: summary.title ?? title,
    extract: extract.slice(0, 1600),
    description: summary.description,
    url:
      summary.content_urls?.desktop?.page ??
      `https://en.wikipedia.org/wiki/${encodeURIComponent((summary.title ?? title).replace(/ /g, "_"))}`,
  };
}

async function opensearch(
  query: string,
  userAgent: string,
): Promise<string | null> {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.searchParams.set("action", "opensearch");
  url.searchParams.set("search", query);
  url.searchParams.set("limit", "3");
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");

  const response = await fetch(url, {
    headers: { "User-Agent": userAgent, Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
    next: { revalidate: 86400 },
  });
  if (!response.ok) return null;

  const payload = (await response.json()) as OpenSearchResponse;
  const titles = Array.isArray(payload[1]) ? payload[1] : [];
  return titles[0] ?? null;
}

/**
 * Free external lookup. Cleans question filler, tolerates common typos, and
 * accepts a source only when its title or extract matches the query.
 */
export async function lookupWikipedia(
  question: string,
  userAgent: string,
): Promise<WikiSource | null> {
  const cleaned = cleanSearchQuery(question);
  const main = mainTerm(cleaned);

  try {
    const searchUrl = new URL("https://en.wikipedia.org/w/api.php");
    searchUrl.searchParams.set("action", "query");
    searchUrl.searchParams.set("list", "search");
    searchUrl.searchParams.set("srsearch", cleaned);
    searchUrl.searchParams.set("srlimit", "5");
    searchUrl.searchParams.set("format", "json");
    searchUrl.searchParams.set("origin", "*");

    const searchResponse = await fetch(searchUrl, {
      headers: {
        "User-Agent": userAgent,
        "Api-User-Agent": userAgent,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6000),
      next: { revalidate: 86400 },
    });

    if (searchResponse.ok) {
      const search = (await searchResponse.json()) as SearchResponse;
      const results = search.query?.search ?? [];

      const ranked = results
        .map((result) => ({
          title: result.title,
          score: relevance(cleaned, `${result.title} ${stripHtml(result.snippet ?? "")}`),
        }))
        .sort((a, b) => b.score - a.score);

      const candidates = ranked
        .filter((candidate) => candidate.score >= 2 || titleMatches(candidate.title, main))
        .slice(0, 3);

      for (const candidate of candidates) {
        const source = await fetchSummary(candidate.title, userAgent);
        if (source) return source;
      }
    }

    // Typo / suggestion fallback.
    const suggested = await opensearch(cleaned, userAgent);
    if (suggested && titleMatches(suggested, main)) {
      const source = await fetchSummary(suggested, userAgent);
      if (source) return source;
    }

    return null;
  } catch (error) {
    console.error("wikipedia lookup failed", error instanceof Error ? error.message : error);
    return null;
  }
}
