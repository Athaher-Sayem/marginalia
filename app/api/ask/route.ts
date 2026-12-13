import { after } from "next/server";
import { getDb } from "@/lib/db";
import { HttpError, publicMessage } from "@/lib/errors";
import { AskSchema, enforceRateLimits, logQuery } from "@/lib/guard";
import { collapseWhitespace } from "@/lib/normalize";
import { answerQuestion } from "@/lib/pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

    const result = await answerQuestion(sql, question, { sessionId });

    after(async () => {
      try {
        await logQuery(sql, {
          question,
          route: result.route,
          scopeScore: result.meta.scopeScore,
          sectionsUsed: result.meta.sectionsUsed,
          tokensIn: result.meta.tokensIn,
          tokensOut: result.meta.tokensOut,
          embeddingTokens: result.meta.embeddingTokens,
          latencyMs: Date.now() - started,
        });
      } catch (error) {
        console.error("query log failed", error);
      }
    });

    return json(result);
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
