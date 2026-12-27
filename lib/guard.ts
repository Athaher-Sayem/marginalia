import { createHash } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { DocumentSchema } from "./document";
import { HttpError } from "./errors";

type Sql = ReturnType<typeof postgres>;

export const AskSchema = z.object({
  question: z.string().trim().min(3).max(300),
  sessionId: z.string().trim().max(100).optional(),
  document: DocumentSchema.optional(),
});

const VISITOR_LIMIT = Number(process.env.RATE_VISITOR_LIMIT ?? 20);
const VISITOR_WINDOW_SECONDS = 3600;
const GLOBAL_LIMIT = Number(process.env.RATE_GLOBAL_LIMIT ?? 300);
const GLOBAL_WINDOW_SECONDS = 86_400;

function clientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return "local";
}

function visitorKey(request: Request): string {
  const salt = process.env.RATE_SALT ?? "marginalia";
  const digest = createHash("sha256").update(`${salt}:${clientIp(request)}`).digest("hex");
  return `visitor:${digest.slice(0, 20)}`;
}

/** Both counters in one round trip: per visitor per hour, plus a global daily ceiling. */
export async function enforceRateLimits(sql: Sql, request: Request): Promise<void> {
  const rows = await sql<
    { scope: string; allowed: boolean; used: number; reset_at: Date }[]
  >`
    select scope, allowed, used, reset_at
    from consume_limits(
      ${visitorKey(request)},
      ${VISITOR_LIMIT},
      ${VISITOR_WINDOW_SECONDS},
      ${GLOBAL_LIMIT},
      ${GLOBAL_WINDOW_SECONDS}
    )
  `;

  const globalRow = rows.find((row) => row.scope === "global");
  if (!globalRow?.allowed) {
    const retrySeconds = globalRow
      ? Math.max(1, Math.ceil((globalRow.reset_at.getTime() - Date.now()) / 1000))
      : 3600;
    throw new HttpError(
      429,
      "The daily free quota for this demo is used up. Please come back tomorrow.",
      retrySeconds,
    );
  }

  const visitorRow = rows.find((row) => row.scope === "visitor");
  if (!visitorRow?.allowed) {
    const retrySeconds = Math.max(
      1,
      Math.ceil(((visitorRow?.reset_at.getTime() ?? Date.now() + 3_600_000) - Date.now()) / 1000),
    );
    const minutes = Math.max(1, Math.ceil(retrySeconds / 60));
    throw new HttpError(
      429,
      `You have asked ${VISITOR_LIMIT} questions this hour. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      retrySeconds,
    );
  }
}

export async function logQuery(
  sql: Sql,
  entry: {
    question: string;
    route: string;
    scopeScore: number;
    sectionsUsed: number;
    tokensIn: number;
    tokensOut: number;
    embeddingTokens: number;
    latencyMs: number;
  },
): Promise<void> {
  await sql`
    insert into queries
      (question, route, scope_score, sections_used, tokens_in, tokens_out, embedding_tokens, latency_ms)
    values
      (${entry.question}, ${entry.route}, ${entry.scopeScore}, ${entry.sectionsUsed},
       ${entry.tokensIn}, ${entry.tokensOut}, ${entry.embeddingTokens}, ${entry.latencyMs})
  `;
}
