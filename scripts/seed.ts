import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import postgres from "postgres";
import { embedTexts } from "../lib/embed.js";

config({ path: ".env.local", quiet: true });

type ChunksFile = {
  documents: { slug: string; title: string; pageCount: number }[];
  sections: {
    slug: string;
    position: number;
    heading: string;
    pageStart: number;
    pageEnd: number;
    content: string;
    words: number;
    tokens: number;
  }[];
};

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL missing in .env.local");

const sql = postgres(url, {
  max: 2,
  connect_timeout: 15,
  prepare: false,
  ssl: process.env.DATABASE_SSL === "disable" ? false : "require",
  onnotice: () => {},
});

const chunksFile = JSON.parse(await readFile("data/chunks.json", "utf8")) as ChunksFile;

if (chunksFile.sections.length !== 16) {
  throw new Error(`Expected 16 sections, found ${chunksFile.sections.length}`);
}

const inputs = chunksFile.sections.map(
  (section) => `${section.heading}. ${section.content}`,
);

console.log(`embedding ${inputs.length} sections with the full embedding model…`);
const embedding = await embedTexts(inputs);

if (embedding.vectors.length !== inputs.length) {
  throw new Error("Stored more embeddings than sections");
}
if (embedding.dimensions !== 4096) {
  throw new Error(`Expected 4096 dimensions, got ${embedding.dimensions}`);
}

await sql.begin(async (tx) => {
  await tx`truncate table documents restart identity cascade`;

  const docIds = new Map<string, number>();
  for (const document of chunksFile.documents) {
    const [row] = await tx<{ id: number }[]>`
      insert into documents (slug, title, page_count)
      values (${document.slug}, ${document.title}, ${document.pageCount})
      returning id
    `;
    docIds.set(document.slug, row!.id);
  }

  for (const [index, section] of chunksFile.sections.entries()) {
    const documentId = docIds.get(section.slug);
    if (!documentId) throw new Error(`Unknown document ${section.slug}`);
    const vector = `[${embedding.vectors[index]!.join(",")}]`;

    await tx`
      insert into chunks
        (document_id, position, heading, page_start, page_end, content, words, tokens, embedding)
      values
        (${documentId}, ${section.position}, ${section.heading}, ${section.pageStart},
         ${section.pageEnd}, ${section.content}, ${section.words}, ${section.tokens},
         ${vector}::vector)
    `;
  }
});

const [stats] = await sql<
  { sections: number; embedded: number; dimensions: number }[]
>`
  select
    (select count(*)::int from chunks) as sections,
    (select count(*)::int from chunks where embedding is not null) as embedded,
    (select vector_dims(embedding) from chunks limit 1) as dimensions
`;

console.log(
  `seeded ${stats?.sections} sections, ${stats?.embedded} embedded at ${stats?.dimensions} dimensions`,
);
console.log(`embedding tokens used: ${embedding.tokens}`);

await sql.end({ timeout: 5 });
