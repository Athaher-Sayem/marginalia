import postgres from "postgres";

type Sql = ReturnType<typeof postgres>;

const globalForDb = globalThis as unknown as { __marginaliaSql?: Sql };

/**
 * Single Postgres client shared across hot reloads and lambda invocations.
 * Supabase requires TLS; connection is opened lazily on first query.
 */
export function getDb(): Sql {
  if (globalForDb.__marginaliaSql) return globalForDb.__marginaliaSql;

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not configured");
  }

  const sql = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 4),
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    ssl: process.env.DATABASE_SSL === "disable" ? false : "require",
    onnotice: () => {},
  });

  globalForDb.__marginaliaSql = sql;
  return sql;
}
