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

type SummaryResponse = {
  title?: string;
  extract?: string;
  description?: string;
  type?: string;
  content_urls?: { desktop?: { page?: string } };
};

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

function relevance(question: string, text: string): number {
  const haystack = text.toLowerCase();
  return significantTerms(question)
    .filter((term) => term.length >= 4)
    .reduce((score, term) => score + (haystack.includes(term) ? 1 : 0), 0);
}

/**
 * Free, key-less web lookup. Returns null on any failure so the caller can
 * fall back to general model knowledge.
 */
export async function lookupWikipedia(
  question: string,
  userAgent: string,
): Promise<WikiSource | null> {
  try {
    const searchUrl = new URL("https://en.wikipedia.org/w/api.php");
    searchUrl.searchParams.set("action", "query");
    searchUrl.searchParams.set("list", "search");
    searchUrl.searchParams.set("srsearch", question);
    searchUrl.searchParams.set("srlimit", "3");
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
    if (!searchResponse.ok) return null;

    const search = (await searchResponse.json()) as SearchResponse;
    const results = search.query?.search ?? [];
    if (results.length === 0) return null;

    const ranked = results
      .map((result) => ({
        title: result.title,
        score: relevance(question, `${result.title} ${stripHtml(result.snippet ?? "")}`),
      }))
      .sort((a, b) => b.score - a.score);

    const best = ranked[0];
    if (!best || best.score < 1) return null;

    // The article title must share a meaningful term with the question.
    // This keeps a vague result (for example "ChatGPT" for a question about
    // training data) from being presented as a source.
    if (relevance(question, best.title) < 1) return null;

    const summaryResponse = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(best.title)}?redirect=true`,
      {
        headers: { "User-Agent": userAgent, Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
        next: { revalidate: 86400 },
      },
    );
    if (!summaryResponse.ok) return null;

    const summary = (await summaryResponse.json()) as SummaryResponse;
    const extract = (summary.extract ?? "").trim();
    if (!extract || summary.type === "disambiguation") return null;

    return {
      title: summary.title ?? best.title,
      extract: extract.slice(0, 1600),
      description: summary.description,
      url:
        summary.content_urls?.desktop?.page ??
        `https://en.wikipedia.org/wiki/${encodeURIComponent(best.title.replace(/ /g, "_"))}`,
    };
  } catch (error) {
    console.error("wikipedia lookup failed", error instanceof Error ? error.message : error);
    return null;
  }
}
