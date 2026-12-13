import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL missing. Fill .env.local first.");
  process.exit(1);
}

const sql = postgres(url, {
  max: 2,
  connect_timeout: 15,
  prepare: false,
  ssl: process.env.DATABASE_SSL === "disable" ? false : "require",
  onnotice: () => {},
});

try {
  const [row] = await sql<
    { version: string; now: string; extensions: string[] }[]
  >`
    select version() as version,
           now()::text as now,
           array(
             select extname from pg_extension order by extname
           ) as extensions
  `;
  console.log("connected:", row.version.split(",")[0]);
  console.log("server time:", row.now);
  console.log("installed extensions:", row.extensions.join(", ") || "(none)");
} catch (error) {
  console.error("connection failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
