import { after } from "next/server";
import { lookupCache } from "@/lib/cache";
import { getDb } from "@/lib/db";
import { getLlmSettings } from "@/lib/env";
import { HttpError, publicMessage } from "@/lib/errors";
import { AskSchema, enforceRateLimits, logQuery } from "@/lib/guard";
import { chatJson } from "@/lib/llm";
import { collapseWhitespace } from "@/lib/normalize";
import {
  GROUNDED_SYSTEM,
  OUTSIDE_SYSTEM,
  groundedUser,
  outsideUser,
} from "@/lib/prompts";
import { excerpt, retrieveChunks } from "@/lib/retrieval";
import type { AskResponse, Citation } from "@/lib/types";
import { lookupWikipedia } from "@/lib/wiki";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const OFFTopic_FALLBACK =
  "That question sits outside machine learning, so this reading companion cannot help with it. Ask me about supervised or unsupervised learning.";

function json(payload: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  return Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  const started = Date.now();

  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = AskSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new HttpError(400, "Please ask a question between 3 and 300 characters.");
    }

    const question = collapseWhitespace(parsed.data.question);
    const sessionId = parsed.data.sessionId ?? "web";
    const sql = getDb();

    await enforceRateLimits(sql, request);

    const cached = await lookupCache(sql, question);
    if (cached) {
      const payload: AskResponse = {
        route: "cache",
        answer: cached.answer,
        citations: cached.citations,
        meta: {
          cached: true,
          tokensIn: 0,
          tokensOut: 0,
          latencyMs: Date.now() - started,
          cacheScore: Number(cached.score.toFixed(3)),
          chunksUsed: 0,
        },
      };

      after(async () => {
        try {
          await logQuery(sql, {
            question,
            route: "cache",
            cacheScore: cached.score,
            chunksUsed: 0,
            tokensIn: 0,
            tokensOut: 0,
            latencyMs: Date.now() - started,
          });
        } catch (error) {
          console.error("query log failed", error);
        }
      });

      return json(payload);
    }

    const settings = getLlmSettings();
    const chunks = await retrieveChunks(sql, question, 3);

    let answer = "";
    let route: AskResponse["route"] = "pdf";
    let citations: Citation[] = [];
    let sourceUrl: string | undefined;
    let tokensIn = 0;
    let tokensOut = 0;

    if (chunks.length > 0) {
      const grounded = await chatJson<{ grounded?: boolean; answer?: string }>({
        system: GROUNDED_SYSTEM,
        user: groundedUser(question, chunks),
        sessionId,
        maxTokens: 320,
      });
      tokensIn += grounded.tokensIn;
      tokensOut += grounded.tokensOut;

      if (grounded.data.grounded === true && grounded.data.answer?.trim()) {
        answer = grounded.data.answer.trim();
        citations = chunks.map((chunk) => ({
          document: chunk.documentSlug,
          page: chunk.pageStart,
          pageEnd: chunk.pageEnd,
          heading: chunk.heading,
          quote: excerpt(chunk.content),
        }));
      }
    }

    if (!answer) {
      const wiki = await lookupWikipedia(question, settings.wikiUserAgent);

      const outside = await chatJson<{ scope?: string; answer?: string }>({
        system: OUTSIDE_SYSTEM,
        user: outsideUser(question, wiki),
        sessionId,
        maxTokens: 340,
      });
      tokensIn += outside.tokensIn;
      tokensOut += outside.tokensOut;

      if (outside.data.scope === "offtopic") {
        route = "offtopic";
        answer = outside.data.answer?.trim() || OFFTopic_FALLBACK;
      } else {
        route = wiki ? "wiki" : "model";
        answer = outside.data.answer?.trim() || "I could not find a reliable answer to that.";
        sourceUrl = wiki?.url;
      }
    }

    const payload: AskResponse = {
      route,
      answer,
      citations,
      sourceUrl,
      meta: {
        cached: false,
        tokensIn,
        tokensOut,
        latencyMs: Date.now() - started,
        chunksUsed: chunks.length,
      },
    };

    after(async () => {
      try {
        await logQuery(sql, {
          question,
          route,
          chunksUsed: chunks.length,
          tokensIn,
          tokensOut,
          latencyMs: Date.now() - started,
        });
      } catch (error) {
        console.error("query log failed", error);
      }
    });

    return json(payload);
  } catch (error) {
    if (!(error instanceof HttpError)) {
      console.error("ask failed", error);
    }
    const { status, message } = publicMessage(error);
    const retryAfter = error instanceof HttpError ? error.retryAfterSeconds : undefined;
    return json(
      { error: message },
      status,
      retryAfter ? { "Retry-After": String(retryAfter) } : undefined,
    );
  }
}

export async function GET(): Promise<Response> {
  return json({ error: "Use POST with a question." }, 405);
}
