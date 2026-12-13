import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type HealthRow = {
  sections: number;
  embedded: number;
  documents: number;
  now: string;
};

export async function GET(): Promise<Response> {
  try {
    const sql = getDb();
    const [row] = await sql<HealthRow[]>`
      select
        (select count(*)::int from chunks) as sections,
        (select count(*)::int from chunks where embedding is not null) as embedded,
        (select count(*)::int from documents) as documents,
        now()::text as now
    `;
    return Response.json(
      {
        ok: true,
        sections: row?.sections ?? 0,
        embedded: row?.embedded ?? 0,
        documents: row?.documents ?? 0,
        now: row?.now,
      },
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
