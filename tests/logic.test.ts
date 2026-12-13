import { describe, expect, it } from "vitest";
import { AnswerValidationError, normalizeAnswer } from "../lib/answer";
import { parseJsonObject } from "../lib/llm";
import { normalizeQuestion } from "../lib/normalize";
import { ANSWER_JSON_SCHEMA, buildOutsideUser, buildPdfUser } from "../lib/prompts";
import { EMBEDDING_DIMENSIONS, vectorLiteral } from "../lib/scope";
import type { SectionMatch } from "../lib/types";
import { cleanSearchQuery } from "../lib/wiki";

function section(overrides: Partial<SectionMatch> = {}): SectionMatch {
  return {
    id: 1,
    documentSlug: "supervised-machine-learning",
    documentTitle: "Supervised Machine Learning",
    heading: "Supervised Machine Learning",
    pageStart: 1,
    pageEnd: 1,
    content:
      "Supervised learning is a type of machine learning where a model learns from labelled data, meaning each input has a correct output.",
    score: 0.8,
    ...overrides,
  };
}

function rawAnswer(overrides: Record<string, unknown> = {}) {
  return {
    scope: "pdf",
    summary: "Supervised learning learns from labelled data so predictions can be checked.",
    blocks: [
      {
        kind: "points",
        heading: "How it works",
        items: ["Each input has a known output.", "The model reduces prediction errors."],
        text: "",
        columns: [],
        rows: [],
      },
    ],
    note: "",
    sources: [
      {
        section: 1,
        quote: "Supervised learning is a type of machine learning where a model learns from labelled data",
      },
    ],
    ...overrides,
  };
}

describe("normalizeQuestion", () => {
  it("lowercases, strips punctuation and collapses whitespace", () => {
    expect(normalizeQuestion("  What is SVM?! ")).toBe("what is svm");
  });

  it("corrects the common misspelling of unsupervised", () => {
    expect(normalizeQuestion("unsupervized learning")).toBe("unsupervised learning");
  });
});

describe("vectorLiteral", () => {
  it("accepts the full 4096 dimensions", () => {
    const literal = vectorLiteral(new Array(EMBEDDING_DIMENSIONS).fill(0.1));
    expect(literal.startsWith("[")).toBe(true);
    expect(literal.endsWith("]")).toBe(true);
    expect(literal.split(",")).toHaveLength(EMBEDDING_DIMENSIONS);
  });

  it("rejects the wrong dimension count", () => {
    expect(() => vectorLiteral([0.1, 0.2])).toThrow(/dimensions/);
  });

  it("rejects non-finite values", () => {
    const vector = new Array(EMBEDDING_DIMENSIONS).fill(0.1);
    vector[10] = Number.NaN;
    expect(() => vectorLiteral(vector)).toThrow(/non-finite/);
  });
});

describe("normalizeAnswer", () => {
  it("keeps valid points and table blocks", () => {
    const result = normalizeAnswer(
      rawAnswer({
        blocks: [
          rawAnswer().blocks[0],
          {
            kind: "table",
            heading: "Comparison",
            items: [],
            text: "",
            columns: ["", "A", "B"],
            rows: [["First", "one", "two"]],
          },
        ],
      }),
      [section()],
    );

    expect(result.answer.blocks).toHaveLength(2);
    expect(result.answer.blocks[1]?.kind).toBe("table");
    expect(result.citations).toHaveLength(1);
    expect(result.citations[0]?.page).toBe(1);
  });

  it("maps a quote to the section that actually contains it", () => {
    const first = section({ heading: "First", content: "The notes contain a sentence about labels." });
    const second = section({
      heading: "Second",
      pageStart: 3,
      content: "A decision tree has nodes and leaves.",
    });

    const result = normalizeAnswer(
      rawAnswer({
        sources: [{ section: 2, quote: "The notes contain a sentence about labels." }],
      }),
      [first, second],
    );

    expect(result.citations).toHaveLength(1);
    expect(result.citations[0]?.heading).toBe("First");
  });

  it("drops a quote that is not in any section", () => {
    const result = normalizeAnswer(
      rawAnswer({ sources: [{ section: 1, quote: "This sentence was invented by the model." }] }),
      [section()],
    );

    expect(result.citations).toHaveLength(0);
    expect(result.invalidSources).toBe(1);
  });

  it("drops a table without columns and throws if no blocks remain", () => {
    expect(() =>
      normalizeAnswer(
        rawAnswer({
          blocks: [
            {
              kind: "table",
              heading: "",
              items: [],
              text: "",
              columns: [],
              rows: [],
            },
          ],
        }),
        [section()],
      ),
    ).toThrow(AnswerValidationError);
  });

  it("omits an empty note", () => {
    const result = normalizeAnswer(rawAnswer({ note: "" }), [section()]);
    expect(result.answer.note).toBeUndefined();
  });

  it("rejects an answer with no blocks", () => {
    expect(() => normalizeAnswer(rawAnswer({ blocks: [] }), [section()])).toThrow(
      AnswerValidationError,
    );
  });

  it("renumbers markers to the verified citation list", () => {
    const first = section();
    const second = section({
      heading: "Decision Trees",
      pageStart: 3,
      content: "A decision tree has nodes and leaves.",
    });

    const result = normalizeAnswer(
      rawAnswer({
        summary: "First claim [1]. Second claim [3].",
        sources: [
          {
            section: 1,
            quote:
              "Supervised learning is a type of machine learning where a model learns from labelled data",
          },
          { section: 2, quote: "A decision tree has nodes and leaves." },
        ],
      }),
      [first, second],
    );

    expect(result.citations).toHaveLength(2);
    expect(result.answer.summary).toContain("[1]");
    expect(result.answer.summary).not.toContain("[3]");
  });

  it("maps duplicate sources to one citation number", () => {
    const first = section();
    const second = section({
      heading: "Decision Trees",
      pageStart: 3,
      content: "A decision tree has nodes and leaves.",
    });

    const result = normalizeAnswer(
      rawAnswer({
        summary: "A [1] B [2] C [3].",
        sources: [
          {
            section: 1,
            quote:
              "Supervised learning is a type of machine learning where a model learns from labelled data",
          },
          {
            section: 1,
            quote:
              "Supervised learning is a type of machine learning where a model learns from labelled data",
          },
          { section: 2, quote: "A decision tree has nodes and leaves." },
        ],
      }),
      [first, second],
    );

    expect(result.citations).toHaveLength(2);
    expect(result.answer.summary).toBe("A [1] B [1] C [2].");
  });

  it("removes markers for sources that failed verification", () => {
    const result = normalizeAnswer(
      rawAnswer({
        summary: "Supported [1]. Invented [2].",
        sources: [
          {
            section: 1,
            quote:
              "Supervised learning is a type of machine learning where a model learns from labelled data",
          },
          { section: 1, quote: "This sentence does not exist in the notes." },
        ],
      }),
      [section()],
    );

    expect(result.citations).toHaveLength(1);
    expect(result.invalidSources).toBe(1);
    expect(result.answer.summary).toBe("Supported [1]. Invented.");
  });
});

describe("prompts", () => {
  it("numbers every section and marks the top three", () => {
    const sections = Array.from({ length: 5 }, (_, index) =>
      section({ id: index + 1, heading: `Section ${index + 1}` }),
    );
    const prompt = buildPdfUser("What is supervised learning?", sections);

    expect(prompt).toContain("[1]");
    expect(prompt).toContain("[5]");
    expect(prompt.match(/\(most relevant\)/g)).toHaveLength(3);
    expect(prompt).toContain("page 1");
  });

  it("includes a Wikipedia reference when supplied", () => {
    const prompt = buildOutsideUser("What is reinforcement learning?", {
      title: "Reinforcement learning",
      extract: "An agent learns from rewards.",
      url: "https://en.wikipedia.org/wiki/Reinforcement_learning",
    });
    expect(prompt).toContain("An agent learns from rewards.");
    expect(prompt).toContain("https://en.wikipedia.org/wiki/Reinforcement_learning");
  });

  it("has the required top-level schema fields", () => {
    expect(ANSWER_JSON_SCHEMA.required).toEqual([
      "scope",
      "summary",
      "blocks",
      "note",
      "sources",
    ]);
  });
});

describe("cleanSearchQuery", () => {
  it("strips question filler and punctuation", () => {
    expect(cleanSearchQuery("What is the capital of France?")).toBe("capital of france");
  });

  it("corrects the wikipedia typo", () => {
    expect(cleanSearchQuery("What wikipidia ?")).toBe("wikipedia");
  });

  it("keeps the subject of who questions", () => {
    expect(cleanSearchQuery("Who won the world cup in 2022?")).toBe(
      "won the world cup in 2022",
    );
  });

  it("strips request phrases", () => {
    expect(cleanSearchQuery("Tell me about black holes")).toBe("black holes");
  });
});

describe("parseJsonObject", () => {
  it("parses plain, fenced and prose-wrapped JSON", () => {
    expect(parseJsonObject<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonObject<{ a: number }>('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonObject<{ a: number }>('Here: {"a":1} done')).toEqual({ a: 1 });
  });

  it("throws when there is no object", () => {
    expect(() => parseJsonObject("nothing here")).toThrow();
  });
});
