import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, "data", "raw");
const OUT_DIR = path.join(ROOT, "data");

type RawPage = { page: number; text: string };
type RawDoc = { slug: string; title: string; file: string; pages: RawPage[] };
type SectionConfig = { heading: string; start: string };

type DocConfig = {
  slug: string;
  label: string;
  title: string;
  sections: SectionConfig[];
};

const CONFIG: DocConfig[] = [
  {
    slug: "supervised-machine-learning",
    label: "Supervised",
    title: "Supervised Machine Learning",
    sections: [
      {
        heading: "Supervised Machine Learning",
        start: "Supervised learning is a type of machine learning",
      },
      { heading: "Types of Supervised Learning", start: "Now, Supervised learning can be applied" },
      {
        heading: "Working of Supervised Machine Learning",
        start: "The working of supervised machine learning follows",
      },
      {
        heading: "Supervised Machine Learning Algorithms",
        start: "Supervised learning includes different types of algorithms",
      },
      { heading: "Examples", start: "Fraud Detection in Banking" },
      { heading: "Advantages", start: "Easy to understand and implement as it learns" },
      { heading: "Disadvantages", start: "Requires large amounts of labeled data" },
    ],
  },
  {
    slug: "unsupervised-machine-learning",
    label: "Unsupervised",
    title: "Unsupervised Machine Learning",
    sections: [
      {
        heading: "Unsupervised Machine Learning",
        start: "Unsupervised Learning is a type of machine learning",
      },
      {
        heading: "Working of Unsupervised Learning",
        start: "The working of unsupervised machine learning can be explained",
      },
      {
        heading: "Types of Unsupervised Algorithms",
        start: "There are mainly 3 types of Unsupervised Algorithms",
      },
      {
        heading: "Clustering Algorithms",
        start: "Clustering is an unsupervised machine learning technique",
      },
      {
        heading: "Association Rule Learning",
        start: "Association rule learning is a rule-based",
      },
      {
        heading: "Dimensionality Reduction",
        start: "Dimensionality reduction is the process of decreasing",
      },
      { heading: "Applications", start: "Customer Segmentation: Algorithms cluster customers" },
      { heading: "Advantages", start: "Works with raw, unlabeled data" },
      { heading: "Challenges", start: "Noisy data and outliers can distort patterns" },
    ],
  },
];

const SENTINEL = (page: number) => `\u0000PAGE:${page}\u0000`;

function flatten(doc: RawDoc): { text: string; pageOf: (index: number) => number } {
  const parts: string[] = [];
  const boundaries: { index: number; page: number }[] = [];
  let cursor = 0;
  for (const page of doc.pages) {
    const sentinel = SENTINEL(page.page);
    boundaries.push({ index: cursor, page: page.page });
    parts.push(sentinel, page.text, "\n");
    cursor += sentinel.length + page.text.length + 1;
  }
  const text = parts.join("");

  const pageOf = (index: number): number => {
    let page = doc.pages[0]?.page ?? 1;
    for (const boundary of boundaries) {
      if (boundary.index <= index) page = boundary.page;
      else break;
    }
    return page;
  };

  return { text, pageOf };
}

function tidy(raw: string): string {
  return raw
    .replace(/\u0000PAGE:\d+\u0000/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s([.,;:])/g, "$1")
    .trim();
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

type OutSection = {
  slug: string;
  position: number;
  heading: string;
  pageStart: number;
  pageEnd: number;
  content: string;
  words: number;
  tokens: number;
};

await mkdir(OUT_DIR, { recursive: true });

const documents: { slug: string; title: string; pageCount: number }[] = [];
const sections: OutSection[] = [];

for (const config of CONFIG) {
  const raw = JSON.parse(await readFile(path.join(RAW_DIR, `${config.slug}.json`), "utf8")) as RawDoc;
  const { text, pageOf } = flatten(raw);

  const located = config.sections.map((section) => {
    const index = text.indexOf(section.start);
    if (index < 0) throw new Error(`[${config.slug}] section marker not found: ${section.start}`);
    return { ...section, index };
  });

  // Ensure markers appear in order; otherwise the slice logic would silently overlap.
  for (let i = 1; i < located.length; i++) {
    if (located[i]!.index <= located[i - 1]!.index) {
      throw new Error(`[${config.slug}] section markers out of order at "${located[i]!.heading}"`);
    }
  }

  located.forEach((section, i) => {
    const end = i + 1 < located.length ? located[i + 1]!.index : text.length;
    const content = tidy(text.slice(section.index, end));
    const pageStart = pageOf(section.index);
    const pageEnd = pageOf(Math.max(section.index, end - 1));
    const words = countWords(content);
    sections.push({
      slug: config.slug,
      position: i + 1,
      heading: section.heading,
      pageStart,
      pageEnd,
      content,
      words,
      tokens: Math.ceil(words * 1.35),
    });
  });

  documents.push({ slug: config.slug, title: config.title, pageCount: raw.pages.length });
  console.log(`${config.label}: ${located.length} sections, ${raw.pages.length} pages`);
}

await writeFile(
  path.join(OUT_DIR, "chunks.json"),
  JSON.stringify({ generatedAt: new Date().toISOString(), documents, sections }, null, 2),
  "utf8",
);

// Human review copy: headings, pages, first 160 characters.
const preview = sections
  .map(
    (section, index) =>
      `${index + 1}. [${section.slug} p.${section.pageStart}-${section.pageEnd}] ${section.heading}` +
      `\n   ${section.tokens} tokens · ${section.content.slice(0, 160)}...`,
  )
  .join("\n\n");
await writeFile(path.join(OUT_DIR, "chunks.preview.md"), `${preview}\n`, "utf8");

const totalTokens = sections.reduce((sum, section) => sum + section.tokens, 0);
console.log(`wrote ${sections.length} sections, ~${totalTokens} tokens total`);
