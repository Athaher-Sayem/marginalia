import { mkdir, readFile, writeFile } from "node:fs/promises";
import { config } from "dotenv";
import postgres from "postgres";
import { answerQuestion } from "../lib/pipeline.js";

config({ path: ".env.local", quiet: true });

type Golden = {
  question: string;
  route: "pdf" | "outside" | "offtopic";
  mustInclude?: string[];
  expectNote?: boolean;
};

type Result = {
  question: string;
  expected: Golden["route"];
  predicted: string;
  routeOk: boolean;
  structureOk: boolean;
  intentOk: boolean;
  noteOk: boolean;
  pass: boolean;
  blocks: string;
  citations: number;
  note: string;
  scopeScore: number;
  tokensIn: number;
  tokensOut: number;
  embeddingTokens: number;
  latencyMs: number;
  summary: string;
  error?: string;
};

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL missing");

const sql = postgres(url, {
  max: 2,
  prepare: false,
  ssl: process.env.DATABASE_SSL === "disable" ? false : "require",
  onnotice: () => {},
});

const golden = JSON.parse(await readFile("eval/golden.json", "utf8")) as {
  questions: Golden[];
};

const arg = process.argv[2];
const limit = arg ? Math.max(1, Number(arg)) : golden.questions.length;
const questions = golden.questions.slice(0, limit);

const rows: Result[] = [];

for (const [index, item] of questions.entries()) {
  const started = performance.now();
  console.log(`[${index + 1}/${questions.length}] ${item.question}`);

  try {
    const result = await answerQuestion(sql, item.question, {
      sessionId: "eval-structured-001",
    });

    const text = [
      result.answer.summary,
      JSON.stringify(result.answer.blocks),
      result.answer.note ?? "",
    ]
      .join(" ")
      .toLowerCase();

    const routeOk =
      item.route === "outside"
        ? result.route === "wiki" || result.route === "model"
        : result.route === item.route;

    const structureOk =
      result.answer.blocks.length >= 1 &&
      result.answer.summary.length > 0 &&
      (item.route !== "pdf" || result.citations.length > 0);

    const intentOk = (item.mustInclude ?? []).every((token) =>
      text.includes(token.toLowerCase()),
    );
    const noteOk = !item.expectNote || Boolean(result.answer.note);
    const pass = routeOk && structureOk && intentOk && noteOk;

    rows.push({
      question: item.question,
      expected: item.route,
      predicted: result.route,
      routeOk,
      structureOk,
      intentOk,
      noteOk,
      pass,
      blocks: result.answer.blocks.map((block) => block.kind).join(", "),
      citations: result.citations.length,
      note: result.answer.note ?? "",
      scopeScore: result.meta.scopeScore,
      tokensIn: result.meta.tokensIn,
      tokensOut: result.meta.tokensOut,
      embeddingTokens: result.meta.embeddingTokens,
      latencyMs: result.meta.latencyMs,
      summary: result.answer.summary,
    });

    console.log(
      `  ${pass ? "PASS" : "FAIL"} route=${result.route} score=${result.meta.scopeScore} blocks=${result.answer.blocks.length} cites=${result.citations.length} ${(result.meta.latencyMs / 1000).toFixed(1)}s`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    rows.push({
      question: item.question,
      expected: item.route,
      predicted: "error",
      routeOk: false,
      structureOk: false,
      intentOk: false,
      noteOk: false,
      pass: false,
      blocks: "",
      citations: 0,
      note: "",
      scopeScore: 0,
      tokensIn: 0,
      tokensOut: 0,
      embeddingTokens: 0,
      latencyMs: Math.round(performance.now() - started),
      summary: "",
      error: message,
    });
    console.log(`  FAIL error: ${message}`);
  }
}

const count = (predicate: (row: Result) => boolean) => rows.filter(predicate).length;
const latencies = rows.map((row) => row.latencyMs).sort((a, b) => a - b);
const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
const tokensIn = rows.reduce((sum, row) => sum + row.tokensIn, 0);
const tokensOut = rows.reduce((sum, row) => sum + row.tokensOut, 0);
const embeddingTokens = rows.reduce((sum, row) => sum + row.embeddingTokens, 0);
const estimatedCost =
  (tokensIn * 0.15 + tokensOut * 0.6 + embeddingTokens * 0.01) / 1_000_000;

const routeAccuracy = count((row) => row.routeOk);
const structureAccuracy = count((row) => row.structureOk);
const intentAccuracy = count((row) => row.intentOk);
const noteAccuracy = count((row) => row.noteOk);
const overall = count((row) => row.pass);

console.log(`\nOverall: ${overall}/${rows.length}`);
console.log(`Route:   ${routeAccuracy}/${rows.length}`);
console.log(`Schema:  ${structureAccuracy}/${rows.length}`);
console.log(`Intent:  ${intentAccuracy}/${rows.length}`);
console.log(`Notes:   ${noteAccuracy}/${rows.length}`);
console.log(`p50 ${p50}ms, p95 ${p95}ms`);
console.log(
  `Tokens: ${tokensIn} in + ${tokensOut} out + ${embeddingTokens} embedding`,
);
console.log(`Estimated list cost: $${estimatedCost.toFixed(4)}`);

await mkdir("eval", { recursive: true });

const report = `# Marginalia — full-context evaluation

Generated: ${new Date().toISOString()}

Corpus: 2 PDFs, 16 sections, 2,364 tokens. Architecture: 4096-dim embeddings,
scope gate at 0.50, full corpus on every generated answer, no answer cache.

## Summary

| Metric | Result |
|---|---:|
| Overall pass | **${overall}/${rows.length}** |
| Route accuracy | ${routeAccuracy}/${rows.length} |
| Structured schema valid | ${structureAccuracy}/${rows.length} |
| All requested parts present | ${intentAccuracy}/${rows.length} |
| Notes present when required | ${noteAccuracy}/${rows.length} |
| p50 latency | ${p50} ms |
| p95 latency | ${p95} ms |
| Prompt tokens | ${tokensIn.toLocaleString()} |
| Completion tokens | ${tokensOut.toLocaleString()} |
| Embedding tokens | ${embeddingTokens.toLocaleString()} |
| Estimated list cost | $${estimatedCost.toFixed(4)} |

## Per-question results

| # | Question | Expected | Predicted | Blocks | Cites | Score | Latency | Result |
|---:|---|---|---|---|---:|---:|---:|---|
${rows
  .map(
    (row, index) =>
      `| ${index + 1} | ${row.question.replace(/\|/g, "\\|")} | ${row.expected} | ${row.predicted} | ${row.blocks} | ${row.citations} | ${row.scopeScore.toFixed(3)} | ${(row.latencyMs / 1000).toFixed(1)}s | ${row.pass ? "pass" : "fail"} |`,
  )
  .join("\n")}

## Failures and notes

${rows
  .filter((row) => !row.pass)
  .map(
    (row) =>
      `### ${row.question}\n\n- expected: ${row.expected}\n- predicted: ${row.predicted}\n- route: ${row.routeOk}\n- schema: ${row.structureOk}\n- intent: ${row.intentOk}\n- note: ${row.noteOk}\n- error: ${row.error ?? "none"}\n- summary: ${row.summary}\n`,
  )
  .join("\n")}

## Method

Each question is sent through the real pipeline: Qwen3-Embedding-8B (4096 dims),
cosine scope gate, full-corpus DeepSeek V4.1 Flash call with strict JSON schema,
quote verification against the source section, then the structured response.
No rate limits are applied in evaluation. Tokens are taken from the API usage
fields; cost uses list prices ($0.15 input / $0.60 output per 1M, $0.01 per 1M
embedding), before Go allowance discounts.
`;

await writeFile("eval/report.md", report, "utf8");
console.log("wrote eval/report.md");

await sql.end({ timeout: 5 });
