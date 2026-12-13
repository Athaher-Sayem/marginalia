import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const sql = getDb();
    const [row] = await sql<{ chunks: number; cache: number; now: string }[]>`
      select
        (select count(*)::int from chunks) as chunks,
        (select count(*)::int from qa_cache) as cache,
        now()::text as now
    `;
    return Response.json(
      { ok: true, chunks: row?.chunks ?? 0, cache: row?.cache ?? 0, now: row?.now },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("health check failed", error);
    return Response.json(
      { ok: false, error: "database unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
