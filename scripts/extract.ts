import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { extractText, getDocumentProxy } from "unpdf";

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, "data", "raw");

/** Website chrome that print-to-PDF drags into every page. */
const NOISE_LINES = [
  /^sign in/i,
  /ne learning algorithms eda/i,
  /^courses$/i,
  /^tutorials$/i,
  /^interview prep$/i,
  /^python for machine learning/i,
  /^machine learning with r/i,
  /^machine learning algorithms$/i,
  /^eda$/i,
  /^math for machine learning/i,
  /^machine learning interview questions/i,
  /^ml projects$/i,
  /^deep learning$/i,
  /^visit course$/i,
  /^what is unsupervised machine learning visit course$/i,
  /^supervised machine learning visit course$/i,
  /^suggested quiz$/i,
];

/** Everything from the end-of-article quiz onward is not article content. */
const QUIZ_MARKERS = [
  "Suggested Quiz",
  "In supervised machine learning, what is the primary purpose",
  "What is Unsupervised Learning?",
];

function cleanTypography(text: string): string {
  return text
    .replace(/\uFFFD/g, "'")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

function stripNoise(text: string): string {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !NOISE_LINES.some((rx) => rx.test(line)))
    .join("\n");
}

type PageText = { page: number; text: string };

async function extractPdf(file: string): Promise<PageText[]> {
  const buffer = await readFile(file);
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = Array.isArray(text) ? text : [text];

  const result: PageText[] = [];
  for (const [index, pageText] of pages.entries()) {
    let cleaned = cleanTypography(stripNoise(pageText ?? ""));

    // Drop the quiz and anything after it, plus any later pages.
    const cutoff = QUIZ_MARKERS.map((marker) => cleaned.indexOf(marker))
      .filter((position) => position >= 0)
      .sort((a, b) => a - b)[0];
    if (cutoff !== undefined) {
      cleaned = cleaned.slice(0, cutoff).trim();
      if (cleaned) result.push({ page: index + 1, text: cleaned });
      break;
    }

    result.push({ page: index + 1, text: cleaned });
  }
  return result;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const files = (await readdir(ROOT)).filter((file) => file.toLowerCase().endsWith(".pdf"));
if (files.length === 0) {
  throw new Error("No PDFs found in the project root");
}

await mkdir(RAW_DIR, { recursive: true });

const manifest: { slug: string; title: string; file: string; pages: number }[] = [];

for (const file of files.sort()) {
  const pages = await extractPdf(path.join(ROOT, file));
  const title = file.replace(/\.pdf$/i, "");
  const slug = slugify(title.split(" - ")[0] ?? title);
  await writeFile(
    path.join(RAW_DIR, `${slug}.json`),
    JSON.stringify({ slug, title, file, pages }, null, 2),
    "utf8",
  );
  manifest.push({ slug, title, file, pages: pages.length });
  const words = pages.reduce((total, page) => total + page.text.split(/\s+/).length, 0);
  console.log(`${slug}: ${pages.length} pages, ~${words} words`);
}

await writeFile(path.join(RAW_DIR, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
console.log(`wrote ${manifest.length} documents to data/raw`);
