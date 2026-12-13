import { z } from "zod";
import { collapseWhitespace } from "./normalize";
import type {
  AnswerBlock,
  AnswerScope,
  Citation,
  SectionMatch,
  StructuredAnswer,
} from "./types";

const RawBlockSchema = z.object({
  kind: z.enum(["points", "steps", "text", "table"]),
  heading: z.string().max(120).default(""),
  items: z.array(z.string().max(400)).max(6).default([]),
  text: z.string().max(1200).default(""),
  columns: z.array(z.string().max(100)).max(4).default([]),
  rows: z.array(z.array(z.string().max(400)).max(4)).max(8).default([]),
});

const RawAnswerSchema = z.object({
  scope: z.enum(["pdf", "outside", "offtopic"]),
  summary: z.string().min(1).max(800),
  blocks: z.array(RawBlockSchema).min(1).max(4),
  note: z.string().max(600).default(""),
  sources: z
    .array(
      z.object({
        section: z.number().int().min(1),
        quote: z.string().min(1).max(1600),
      }),
    )
    .max(6)
    .default([]),
});

export class AnswerValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnswerValidationError";
  }
}

function normalizeForQuote(value: string): string {
  return collapseWhitespace(
    value
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/^[\s"'“”]+/, "")
      .replace(/[\s"'“”]+$/, "")
      .replace(/^(\.{3}|…)\s*/, "")
      .replace(/\s*(\.{3}|…)$/, ""),
  ).toLowerCase();
}

function shortHeading(value: string): string | undefined {
  const heading = collapseWhitespace(value);
  if (!heading) return undefined;
  return heading.slice(0, 80);
}

function toBlock(raw: z.infer<typeof RawBlockSchema>): AnswerBlock | null {
  const heading = shortHeading(raw.heading);

  if (raw.kind === "points" || raw.kind === "steps") {
    const items = raw.items
      .map((item) => collapseWhitespace(item))
      .filter(Boolean)
      .slice(0, 5);
    if (items.length === 0) return null;
    return { kind: raw.kind, heading, items };
  }

  if (raw.kind === "text") {
    const text = collapseWhitespace(raw.text);
    if (!text) return null;
    return { kind: "text", heading, text };
  }

  const columns = raw.columns.map((column) => collapseWhitespace(column)).slice(0, 4);
  if (columns.length < 2 || columns.every((column) => !column)) return null;

  const rows = raw.rows
    .map((row) =>
      Array.from({ length: columns.length }, (_, index) => collapseWhitespace(row[index] ?? "")),
    )
    .filter((row) => row.some(Boolean))
    .slice(0, 6);

  if (rows.length === 0) return null;
  return { kind: "table", heading, columns, rows };
}

export type NormalizedAnswer = {
  answer: StructuredAnswer;
  citations: Citation[];
  invalidSources: number;
};

/**
 * Validates the model's JSON and verifies every quote against the section it
 * claims. Invalid quotes are dropped; the caller decides whether that is fatal.
 */
export function normalizeAnswer(
  raw: unknown,
  sections: SectionMatch[],
): NormalizedAnswer {
  const parsed = RawAnswerSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AnswerValidationError(
      `The answer did not match the expected structure: ${parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join(".")} ${issue.message}`)
        .join("; ")}`,
    );
  }

  const summary = collapseWhitespace(parsed.data.summary);
  if (!summary) {
    throw new AnswerValidationError("The answer has no summary.");
  }

  const blocks: AnswerBlock[] = [];
  for (const rawBlock of parsed.data.blocks) {
    const block = toBlock(rawBlock);
    if (block) blocks.push(block);
    if (blocks.length === 3) break;
  }
  if (blocks.length === 0) {
    throw new AnswerValidationError("The answer has no usable blocks.");
  }

  const note = collapseWhitespace(parsed.data.note) || undefined;

  const citations: Citation[] = [];
  let invalidSources = 0;
  const seen = new Set<string>();
  const haystacks = sections.map((section) => normalizeForQuote(section.content));

  const contains = (index: number, needle: string): boolean =>
    index >= 0 && index < haystacks.length
      ? (haystacks[index]?.includes(needle) ?? false)
      : false;

  for (const source of parsed.data.sources) {
    const quote = collapseWhitespace(source.quote);
    const needle = normalizeForQuote(quote);

    if (needle.length < 8) {
      invalidSources += 1;
      continue;
    }

    // Trust the model's section number only when the quote is actually there.
    // Otherwise find the section that truly contains it.
    const intendedIndex = source.section - 1;
    const matchedIndex = contains(intendedIndex, needle)
      ? intendedIndex
      : sections.findIndex((_, index) => contains(index, needle));

    if (matchedIndex < 0) {
      invalidSources += 1;
      continue;
    }

    const section = sections[matchedIndex]!;
    const key = `${section.documentSlug}:${section.pageStart}:${needle}`;
    if (seen.has(key)) continue;
    seen.add(key);

    citations.push({
      document: section.documentSlug,
      page: section.pageStart,
      pageEnd: section.pageEnd,
      heading: section.heading,
      quote,
    });

    if (citations.length === 4) break;
  }

  const answer: StructuredAnswer = {
    scope: parsed.data.scope as AnswerScope,
    summary,
    blocks,
    ...(note ? { note } : {}),
  };

  return { answer, citations, invalidSources };
}
