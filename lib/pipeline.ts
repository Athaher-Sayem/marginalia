import type postgres from "postgres";
import {
  AnswerValidationError,
  normalizeAnswer,
  type NormalizedAnswer,
} from "./answer";
import { documentSections, type UploadedDocument } from "./document";
import { embedQuery } from "./embed";
import { getLlmSettings } from "./env";
import { HttpError } from "./errors";
import { chatJson } from "./llm";
import {
  ANSWER_JSON_SCHEMA,
  DOCUMENT_SYSTEM,
  OUTSIDE_SYSTEM,
  PDF_SYSTEM,
  buildOutsideUser,
  buildPdfUser,
} from "./prompts";
import { loadSections, rankSections, scopeThreshold } from "./scope";
import type {
  AnswerRoute,
  AskResponse,
  Citation,
  OutsideSource,
  SectionMatch,
  StructuredAnswer,
} from "./types";
import { lookupWikipedia } from "./wiki";

type Sql = ReturnType<typeof postgres>;

type Usage = { tokensIn: number; tokensOut: number };

type OutsideResult = Usage & {
  answer: StructuredAnswer;
  route: AnswerRoute;
  sourceUrl?: string;
  outsideSource?: OutsideSource;
};

const MAX_PDF_ATTEMPTS = 2;

function excerpt(text: string, max = 340): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;

  const cut = clean.slice(0, max);
  const sentenceEnd = Math.max(
    cut.lastIndexOf(". "),
    cut.lastIndexOf("! "),
    cut.lastIndexOf("? "),
  );
  if (sentenceEnd > 120) return cut.slice(0, sentenceEnd + 1);

  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > 0 ? lastSpace : max).trimEnd()}…`;
}

async function requestOutside(question: string, sessionId: string): Promise<OutsideResult> {
  const settings = getLlmSettings();
  const wiki = await lookupWikipedia(question, settings.wikiUserAgent);
  const outsideSource: OutsideSource | undefined = wiki
    ? {
        title: wiki.title,
        excerpt: excerpt(wiki.extract),
        url: wiki.url,
        provider: "wikipedia",
      }
    : undefined;

  let repair: string | undefined;
  let lastError: unknown;
  let tokensIn = 0;
  let tokensOut = 0;

  for (let attempt = 0; attempt < MAX_PDF_ATTEMPTS; attempt++) {
    const user = repair
      ? `${buildOutsideUser(question, wiki)}\n\nYour previous answer failed validation: ${repair} Return a corrected JSON object.`
      : buildOutsideUser(question, wiki);

    const result = await chatJson<unknown>({
      system: OUTSIDE_SYSTEM,
      user,
      sessionId,
      responseSchema: ANSWER_JSON_SCHEMA,
      maxTokens: 2500,
      temperature: attempt === 0 ? 0.25 : 0.05,
    });

    tokensIn += result.tokensIn;
    tokensOut += result.tokensOut;

    try {
      const normalized = normalizeAnswer(result.data, []);
      const scope = normalized.answer.scope === "offtopic" ? "offtopic" : "outside";
      const route: AnswerRoute =
        scope === "offtopic" ? "offtopic" : wiki ? "wiki" : "model";

      return {
        answer: { ...normalized.answer, scope },
        route,
        sourceUrl: route === "wiki" ? wiki?.url : undefined,
        outsideSource: route === "wiki" ? outsideSource : undefined,
        tokensIn,
        tokensOut,
      };
    } catch (error) {
      lastError = error;
      repair =
        error instanceof Error
          ? error.message
          : "The JSON did not match the required structure.";
    }
  }

  console.error("outside answer failed validation", lastError);
  throw new HttpError(502, "The answer could not be formatted. Please try again.");
}

async function requestPdf(
  question: string,
  sections: SectionMatch[],
  sessionId: string,
  kind: "notes" | "document" = "notes",
): Promise<Usage & { normalized: NormalizedAnswer }> {
  let repair: string | undefined;
  let lastError: unknown;
  let tokensIn = 0;
  let tokensOut = 0;

  for (let attempt = 0; attempt < MAX_PDF_ATTEMPTS; attempt++) {
    const result = await chatJson<unknown>({
      system: kind === "document" ? DOCUMENT_SYSTEM : PDF_SYSTEM,
      user: buildPdfUser(question, sections, repair, kind),
      sessionId,
      responseSchema: ANSWER_JSON_SCHEMA,
      maxTokens: 4096,
      temperature: attempt === 0 ? 0.2 : 0.05,
    });

    tokensIn += result.tokensIn;
    tokensOut += result.tokensOut;

    try {
      const normalized = normalizeAnswer(result.data, sections);

      if (normalized.answer.scope === "pdf") {
        const answerText = [
          normalized.answer.summary,
          JSON.stringify(normalized.answer.blocks),
        ].join(" ");
        const hasMarker = /\[\d+\]/.test(answerText);

        if (normalized.citations.length === 0) {
          throw new AnswerValidationError(
            "A pdf answer needs at least one exact quote from a numbered section.",
          );
        }
        if (normalized.invalidSources > 0) {
          throw new AnswerValidationError(
            "Every source quote must exist verbatim in the numbered sections.",
          );
        }
        if (!hasMarker) {
          throw new AnswerValidationError(
            "A pdf answer needs at least one inline citation marker such as [1].",
          );
        }
      }

      return { normalized, tokensIn, tokensOut };
    } catch (error) {
      lastError = error;
      repair =
        error instanceof AnswerValidationError || error instanceof Error
          ? error.message
          : "The JSON did not match the required structure.";
    }
  }

  console.error("pdf answer failed validation", lastError);
  throw new HttpError(502, `The answer could not be verified against the ${kind}. Please try again.`);
}

/** Answers from the visitor's own document only, or says that it is not in there. */
export async function answerFromDocument(
  question: string,
  document: UploadedDocument,
  options: { sessionId: string },
): Promise<AskResponse> {
  const started = Date.now();
  const sections = documentSections(document);
  const { normalized, tokensIn, tokensOut } = await requestPdf(
    question,
    sections,
    options.sessionId,
    "document",
  );
  const routes = { pdf: "pdf", outside: "not_found", offtopic: "offtopic" } as const;

  return {
    route: routes[normalized.answer.scope],
    answer: normalized.answer,
    citations: normalized.answer.scope === "pdf" ? normalized.citations : [],
    meta: {
      scopeScore: 0,
      scopeFallback: false,
      tokensIn,
      tokensOut,
      embeddingTokens: 0,
      latencyMs: Date.now() - started,
      sectionsUsed: sections.length,
    },
  };
}

export async function answerQuestion(
  sql: Sql,
  question: string,
  options: { sessionId: string },
): Promise<AskResponse> {
  const started = Date.now();

  let sections: SectionMatch[];
  let topScore = 0;
  let embeddingTokens = 0;
  let scopeFallback = false;

  try {
    const embedding = await embedQuery(question);
    embeddingTokens = embedding.tokens;
    sections = await rankSections(sql, embedding.vector);
    topScore = sections[0]?.score ?? 0;
  } catch (error) {
    // If embeddings are down, still answer from the complete corpus and let
    // the model's own scope flag decide whether the notes cover the question.
    console.warn("scope lookup failed; using full-corpus fallback", error);
    sections = await loadSections(sql);
    topScore = 1;
    scopeFallback = true;
  }

  let tokensIn = 0;
  let tokensOut = 0;
  let route: AnswerRoute;
  let answer: StructuredAnswer;
  let citations: Citation[] = [];
  let sourceUrl: string | undefined;
  let outsideSource: OutsideSource | undefined;

  if (topScore >= scopeThreshold()) {
    const pdf = await requestPdf(question, sections, options.sessionId);
    tokensIn += pdf.tokensIn;
    tokensOut += pdf.tokensOut;

    if (pdf.normalized.answer.scope === "pdf") {
      route = "pdf";
      answer = pdf.normalized.answer;
      citations = pdf.normalized.citations;
    } else if (pdf.normalized.answer.scope === "offtopic") {
      route = "offtopic";
      answer = pdf.normalized.answer;
    } else {
      const outside = await requestOutside(question, options.sessionId);
      tokensIn += outside.tokensIn;
      tokensOut += outside.tokensOut;
      route = outside.route;
      answer = outside.answer;
      sourceUrl = outside.sourceUrl;
      outsideSource = outside.outsideSource;
    }
  } else {
    const outside = await requestOutside(question, options.sessionId);
    tokensIn += outside.tokensIn;
    tokensOut += outside.tokensOut;
    route = outside.route;
    answer = outside.answer;
    sourceUrl = outside.sourceUrl;
    outsideSource = outside.outsideSource;
  }

  return {
    route,
    answer,
    citations,
    sourceUrl,
    outsideSource,
    meta: {
      scopeScore: Number(topScore.toFixed(3)),
      scopeFallback,
      tokensIn,
      tokensOut,
      embeddingTokens,
      latencyMs: Date.now() - started,
      sectionsUsed: sections.length,
    },
  };
}
