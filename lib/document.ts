import { z } from "zod";
import type { SectionMatch } from "./types";

/**
 * A visitor's own PDF. The browser reads it and sends only the text with each
 * question. Nothing is stored on the server.
 */
export const UPLOAD_SLUG = "your-pdf";
/** About 10,000 tokens, so one question stays well below one cent. */
export const MAX_DOCUMENT_CHARS = 40_000;
export const MAX_DOCUMENT_PAGES = 100;
const SECTION_CHARS = 1_800;

export const DocumentSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    pages: z
      .array(z.object({ page: z.number().int().min(1).max(5_000), text: z.string().min(1) }))
      .min(1)
      .max(MAX_DOCUMENT_PAGES),
  })
  .refine(
    (value) => value.pages.reduce((sum, page) => sum + page.text.length, 0) <= MAX_DOCUMENT_CHARS,
    "The document text is too long.",
  );

export type UploadedDocument = z.infer<typeof DocumentSchema>;
export type DocumentPage = UploadedDocument["pages"][number];

export function cleanPageText(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Keeps whole pages from the start until the limit is reached. Empty pages are left out. */
export function fitPages(texts: string[]): { pages: DocumentPage[]; lastPage: number } {
  const pages: DocumentPage[] = [];
  let used = 0;
  let lastPage = 0;
  for (const [index, raw] of texts.entries()) {
    const text = cleanPageText(raw);
    if (text && pages.length === MAX_DOCUMENT_PAGES) break;
    if (used + text.length > MAX_DOCUMENT_CHARS) {
      // A single huge first page is cut, so that there is always something to read.
      if (pages.length === 0) {
        pages.push({ page: index + 1, text: text.slice(0, MAX_DOCUMENT_CHARS) });
        lastPage = index + 1;
      }
      break;
    }
    used += text.length;
    lastPage = index + 1;
    if (text) pages.push({ page: index + 1, text });
  }
  return { pages, lastPage };
}

function splitText(text: string): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > SECTION_CHARS) {
    const window = rest.slice(0, SECTION_CHARS);
    const cut = Math.max(
      window.lastIndexOf("\n"),
      window.lastIndexOf(". ") + 1,
      window.lastIndexOf("? ") + 1,
      window.lastIndexOf("! ") + 1,
    );
    const end = cut > SECTION_CHARS / 2 ? cut : window.lastIndexOf(" ");
    const at = end > SECTION_CHARS / 2 ? end : SECTION_CHARS;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Numbered sections, each on exactly one page, so every citation opens the right page. */
export function documentSections(document: UploadedDocument): SectionMatch[] {
  return document.pages.flatMap((page) => {
    const parts = splitText(page.text);
    return parts.map((content, index) => ({
      id: page.page * 1000 + index,
      documentSlug: UPLOAD_SLUG,
      documentTitle: document.title,
      heading: parts.length > 1 ? `Page ${page.page}, part ${index + 1}` : `Page ${page.page}`,
      pageStart: page.page,
      pageEnd: page.page,
      content,
      score: 0,
    }));
  });
}
