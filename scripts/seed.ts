import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import postgres from "postgres";
import { collapseWhitespace, normalizeQuestion } from "../lib/normalize.js";

config({ path: ".env.local", quiet: true });

type Citation = { document: string; page: number; heading: string; quote: string };

type QaEntry = {
  code: string;
  section: string;
  question: string;
  variants: string[];
  answer: string;
  citations: Citation[];
};

type QaFile = { document: string; entries: QaEntry[] };

type Chunk = {
  slug: string;
  position: number;
  heading: string;
  pageStart: number;
  pageEnd: number;
  content: string;
  words: number;
  tokens: number;
};

type ChunksFile = {
  documents: { slug: string; title: string; pageCount: number }[];
  sections: Chunk[];
};

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL missing in .env.local");

const sql = postgres(url, {
  max: 3,
  connect_timeout: 15,
  prepare: false,
  ssl: process.env.DATABASE_SSL === "disable" ? false : "require",
  onnotice: () => {},
});

const chunksFile = JSON.parse(await readFile("data/chunks.json", "utf8")) as ChunksFile;
const qaFiles = [
  JSON.parse(await readFile("data/qa-supervised.json", "utf8")) as QaFile,
  JSON.parse(await readFile("data/qa-unsupervised.json", "utf8")) as QaFile,
];

const entries = qaFiles.flatMap((file) => file.entries);

// ---------------------------------------------------------------------------
// Verification before a single row is written
// ---------------------------------------------------------------------------

const chunkKey = (slug: string, heading: string, page: number): Chunk | undefined =>
  chunksFile.sections.find(
    (chunk) =>
      chunk.slug === slug &&
      chunk.heading === heading &&
      page >= chunk.pageStart &&
      page <= chunk.pageEnd,
  );

const problems: string[] = [];
const seenNorm = new Map<string, string>();

let variantCount = 0;
for (const entry of entries) {
  if (!entry.answer.trim()) problems.push(`${entry.code}: empty answer`);
  if (entry.variants.length === 0) problems.push(`${entry.code}: no variants`);

  const allQuestions = [entry.question, ...entry.variants];
  for (const question of allQuestions) {
    const norm = normalizeQuestion(question);
    if (!norm) problems.push(`${entry.code}: empty normalised question`);
    const previous = seenNorm.get(norm);
    if (previous) problems.push(`${entry.code}: duplicate question "${question}" (also ${previous})`);
    seenNorm.set(norm, entry.code);
  }

  for (const citation of entry.citations) {
    const chunk = chunkKey(citation.document, citation.heading, citation.page);
    if (!chunk) {
      problems.push(
        `${entry.code}: no section "${citation.heading}" for ${citation.document} p.${citation.page}`,
      );
      continue;
    }
    const haystack = collapseWhitespace(chunk.content).toLowerCase();
    const needle = collapseWhitespace(citation.quote).toLowerCase();
    if (!haystack.includes(needle)) {
      problems.push(`${entry.code}: quote not found in "${citation.heading}" — ${citation.quote.slice(0, 70)}`);
    }
  }

  variantCount += entry.variants.length;
}

const totalRows = entries.length + variantCount;
if (entries.length !== 70) problems.push(`expected 70 canonical entries, found ${entries.length}`);
if (variantCount !== 130) problems.push(`expected 130 variants, found ${variantCount}`);
if (totalRows !== 200) problems.push(`expected 200 cache rows, found ${totalRows}`);

if (problems.length > 0) {
  console.error(`seed aborted with ${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  await sql.end({ timeout: 5 });
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

await sql.begin(async (tx) => {
  await tx`truncate table qa_cache, chunks, documents restart identity cascade`;

  const docIds = new Map<string, number>();
  for (const document of chunksFile.documents) {
    const [row] = await tx<{ id: number }[]>`
      insert into documents (slug, title, page_count)
      values (${document.slug}, ${document.title}, ${document.pageCount})
      returning id
    `;
    docIds.set(document.slug, row!.id);
  }

  for (const chunk of chunksFile.sections) {
    const documentId = docIds.get(chunk.slug);
    if (!documentId) throw new Error(`unknown document ${chunk.slug}`);
    await tx`
      insert into chunks (document_id, position, heading, page_start, page_end, content, words, tokens)
      values (${documentId}, ${chunk.position}, ${chunk.heading}, ${chunk.pageStart},
              ${chunk.pageEnd}, ${chunk.content}, ${chunk.words}, ${chunk.tokens})
    `;
  }

  const canonicalIds = new Map<string, number>();
  for (const entry of entries) {
    const [row] = await tx<{ id: number }[]>`
      insert into qa_cache
        (code, question, question_norm, answer, citations, is_canonical)
      values
        (${entry.code}, ${entry.question}, ${normalizeQuestion(entry.question)},
         ${entry.answer}, ${JSON.stringify(entry.citations)}::jsonb, true)
      returning id
    `;
    canonicalIds.set(entry.code, row!.id);
  }

  for (const entry of entries) {
    const canonicalId = canonicalIds.get(entry.code);
    if (!canonicalId) throw new Error(`missing canonical id for ${entry.code}`);
    for (const [index, variant] of entry.variants.entries()) {
      await tx`
        insert into qa_cache
          (canonical_id, code, question, question_norm, answer, citations, is_canonical)
        values
          (${canonicalId}, ${`${entry.code}-v${index + 1}`}, ${variant},
           ${normalizeQuestion(variant)}, ${entry.answer},
           ${JSON.stringify(entry.citations)}::jsonb, false)
      `;
    }
  }
});

const [stats] = await sql<
  { canonical: number; variants: number; total: number; chunks: number; tokens: number }[]
>`
  select
    (select count(*)::int from qa_cache where is_canonical) as canonical,
    (select count(*)::int from qa_cache where not is_canonical) as variants,
    (select count(*)::int from qa_cache) as total,
    (select count(*)::int from chunks) as chunks,
    (select coalesce(sum(tokens), 0)::int from chunks) as tokens
`;

console.log("seeded:", stats);
console.log(`verified ${totalRows} questions, ${chunksFile.sections.length} sections`);

await sql.end({ timeout: 5 });
