import { mkdir, readFile, writeFile } from "node:fs/promises";
import { config } from "dotenv";
import postgres from "postgres";
import { lookupCache } from "../lib/cache.js";
import { retrieveChunks } from "../lib/retrieval.js";

config({ path: ".env.local", quiet: true });

type Golden = {
  question: string;
  route: "cache" | "pdf" | "outside";
  code?: string;
  heading?: string;
};

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL missing");

const sql = postgres(url, {
  max: 3,
  prepare: false,
  ssl: process.env.DATABASE_SSL === "disable" ? false : "require",
  onnotice: () => {},
});

const golden = JSON.parse(await readFile("eval/golden.json", "utf8")) as {
  questions: Golden[];
};

const CORPUS_TOKENS = 2364;
const PROMPT_TOKENS = 220;

type Result = {
  question: string;
  expected: string;
  predicted: string;
  detail: string;
  pass: boolean;
  tokens: number;
  latencyMs: number;
};

const rows: Result[] = [];

for (const item of golden.questions) {
  const started = performance.now();

  const cache = await lookupCache(sql, item.question);
  const kept = await retrieveChunks(sql, item.question, 3);

  let code: string | null = null;
  let canonicalId: number | null = null;
  if (cache) {
    const [row] = await sql<{ code: string | null; canonical_id: number }[]>`
      select code, coalesce(canonical_id, id)::int as canonical_id
      from qa_cache where id = ${cache.id}
    `;
    code = row?.code ?? null;
    canonicalId = row?.canonical_id ?? null;
  }

  let expectedCanonicalId: number | null = null;
  if (item.route === "cache" && item.code) {
    const [row] = await sql<{ canonical_id: number }[]>`
      select coalesce(canonical_id, id)::int as canonical_id
      from qa_cache where code = ${item.code}
    `;
    expectedCanonicalId = row?.canonical_id ?? null;
  }

  let predicted: string;
  let detail: string;
  let pass = false;
  let tokens = PROMPT_TOKENS;

  if (cache) {
    predicted = "cache";
    detail = `${cache.question} [${cache.score.toFixed(2)}]`;
    pass =
      item.route === "cache" &&
      canonicalId !== null &&
      expectedCanonicalId !== null &&
      canonicalId === expectedCanonicalId;
    tokens = 0;
  } else if (kept.length > 0) {
    predicted = "pdf";
    detail = kept[0]!.heading;
    pass = item.route === "pdf" && item.heading === kept[0]!.heading;
    tokens += kept.reduce((sum, chunk) => sum + Math.ceil(chunk.content.length / 4), 0);
  } else {
    predicted = "outside";
    detail = "no matching section";
    pass = item.route === "outside";
  }

  rows.push({
    question: item.question,
    expected: item.route === "cache" ? `cache:${item.code}` : `${item.route}:${item.heading ?? ""}`,
    predicted: predicted === "cache" ? `cache:${code ?? "?"}` : `${predicted}:${detail}`,
    detail,
    pass,
    tokens,
    latencyMs: Math.round(performance.now() - started),
  });
}

const byRoute = (route: string) => rows.filter((row) => row.expected.startsWith(route));
const summary = (group: Result[]) => ({
  total: group.length,
  passed: group.filter((row) => row.pass).length,
  accuracy: group.length === 0 ? 0 : group.filter((row) => row.pass).length / group.length,
});

const cacheStats = summary(byRoute("cache"));
const pdfStats = summary(byRoute("pdf"));
const outsideStats = summary(byRoute("outside"));
const overall = summary(rows);

const naiveTokens = rows.length * (CORPUS_TOKENS + PROMPT_TOKENS);
const actualTokens = rows.reduce((sum, row) => sum + row.tokens, 0);
const savings = 1 - actualTokens / naiveTokens;

console.log(`\nOverall: ${overall.passed}/${overall.total} (${(overall.accuracy * 100).toFixed(1)}%)`);
console.log(`Cache:   ${cacheStats.passed}/${cacheStats.total} (${(cacheStats.accuracy * 100).toFixed(1)}%)`);
console.log(`PDF:     ${pdfStats.passed}/${pdfStats.total} (${(pdfStats.accuracy * 100).toFixed(1)}%)`);
console.log(`Outside: ${outsideStats.passed}/${outsideStats.total} (${(outsideStats.accuracy * 100).toFixed(1)}%)`);
console.log(
  `Tokens:  ${actualTokens} vs ${naiveTokens} naive → ${(savings * 100).toFixed(1)}% saved\n`,
);

for (const row of rows) {
  console.log(
    `${row.pass ? "PASS" : "FAIL"}  ${row.question}\n      expected ${row.expected}\n      got      ${row.predicted}  (${row.latencyMs}ms)`,
  );
}

await mkdir("eval", { recursive: true });

const report = `# Marginalia — retrieval evaluation

Generated: ${new Date().toISOString()}

Corpus: 2 PDFs, 16 sections, ${CORPUS_TOKENS} tokens. Cache: 200 fixed questions.

## Summary

| Route | Passed | Total | Accuracy |
|---|---:|---:|---:|
| Cache (instant, 0 tokens) | ${cacheStats.passed} | ${cacheStats.total} | ${(cacheStats.accuracy * 100).toFixed(1)}% |
| PDF retrieval | ${pdfStats.passed} | ${pdfStats.total} | ${(pdfStats.accuracy * 100).toFixed(1)}% |
| Outside the PDFs | ${outsideStats.passed} | ${outsideStats.total} | ${(outsideStats.accuracy * 100).toFixed(1)}% |
| **Overall** | **${overall.passed}** | **${overall.total}** | **${(overall.accuracy * 100).toFixed(1)}%** |

## Token estimate

Sending both PDFs on every question costs about ${CORPUS_TOKENS + PROMPT_TOKENS} tokens.
Measured routing for this set costs ${actualTokens} tokens, a saving of **${(savings * 100).toFixed(1)}%**
(${naiveTokens} naive → ${actualTokens} actual).

Cache hits spend zero tokens. Paper-only answers send 3 sections.

## Per-question results

| # | Question | Expected | Predicted | Result |
|---:|---|---|---|---|
${rows
  .map(
    (row, index) =>
      `| ${index + 1} | ${row.question.replace(/\|/g, "\\|")} | ${row.expected} | ${row.predicted.replace(/\|/g, "\\|")} | ${row.pass ? "pass" : "fail"} |`,
  )
  .join("\n")}

## Scope

This evaluation checks **routing** — cache hit, section choice, and outside gating.
It does not score answer wording or groundedness, which requires live model calls.
`;

await writeFile("eval/report.md", report, "utf8");
console.log("wrote eval/report.md");

await sql.end({ timeout: 5 });
