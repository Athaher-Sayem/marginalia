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

  const [counts] = await sql<
    { tables: number; functions: number }[]
  >`
    select
      (select count(*)::int from information_schema.tables
        where table_schema = 'public'
          and table_name in ('documents','chunks','qa_cache','queries','rate_limits')) as tables,
      (select count(*)::int from information_schema.routines
        where routine_schema = 'public'
          and routine_name in ('match_cache','search_chunks','consume_rate','polarity_ok')) as functions
  `;
  console.log(`tables: ${counts?.tables}/5, functions: ${counts?.functions}/4`);
} finally {
  await sql.end({ timeout: 5 });
}
