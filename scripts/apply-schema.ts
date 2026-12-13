import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL missing in .env.local");

const sql = postgres(url, {
  max: 2,
  connect_timeout: 15,
  prepare: false,
  ssl: process.env.DATABASE_SSL === "disable" ? false : "require",
  onnotice: () => {},
});

const schema = await readFile("supabase/schema.sql", "utf8");

try {
  await sql.unsafe(schema);
  console.log("schema applied");

  const [state] = await sql<
    {
      tables: number;
      functions: number;
      vector_version: string | null;
      embedding_column: number;
      cache_table: number;
    }[]
  >`
    select
      (select count(*)::int from information_schema.tables
        where table_schema = 'public'
          and table_name in ('documents','chunks','queries','rate_limits')) as tables,
      (select count(*)::int from information_schema.routines
        where routine_schema = 'public'
          and routine_name in ('consume_rate','consume_limits')) as functions,
      (select extversion from pg_extension where extname = 'vector') as vector_version,
      (select count(*)::int from information_schema.columns
        where table_name = 'chunks' and column_name = 'embedding') as embedding_column,
      (select count(*)::int from information_schema.tables
        where table_schema = 'public' and table_name = 'qa_cache') as cache_table
  `;

  console.log(
    `tables: ${state?.tables}/4, functions: ${state?.functions}/2, vector: ${state?.vector_version ?? "missing"}, embedding column: ${state?.embedding_column}, qa_cache: ${state?.cache_table}`,
  );
} finally {
  await sql.end({ timeout: 5 });
}
