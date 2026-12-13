import { describe, expect, it } from "vitest";
import { parseJsonObject } from "../lib/llm";
import { matchTerms, normalizeQuestion, significantTerms } from "../lib/normalize";
import { groundedUser, outsideUser } from "../lib/prompts";
import { applyPolarity, excerpt, expandQuery } from "../lib/retrieval";
import type { RetrievedChunk } from "../lib/types";

function chunk(overrides: Partial<RetrievedChunk>): RetrievedChunk {
  return {
    id: 1,
    documentSlug: "supervised-machine-learning",
    documentTitle: "Supervised Machine Learning",
    heading: "Supervised Machine Learning",
    pageStart: 1,
    pageEnd: 1,
    content: "Supervised learning learns from labelled data.",
    rank: 0.5,
    ...overrides,
  };
}

describe("normalizeQuestion", () => {
  it("lowercases and strips punctuation", () => {
    expect(normalizeQuestion("What is SVM?!")).toBe("what is svm");
  });

  it("collapses repeated whitespace", () => {
    expect(normalizeQuestion("  what   is\tclustering? ")).toBe("what is clustering");
  });

  it("corrects the common misspelling of unsupervised", () => {
    expect(normalizeQuestion("unsupervized learning")).toBe("unsupervised learning");
    expect(normalizeQuestion("explain unsupervisd learning")).toBe("explain unsupervised learning");
  });
});

describe("matchTerms", () => {
  it("drops corpus-wide words but keeps the learning family", () => {
    expect(matchTerms("What is supervised machine learning?")).toEqual(["supervised"]);
    expect(matchTerms("Explain unsupervised learning.")).toEqual(["unsupervised"]);
  });

  it("keeps 'mean' so K-means is not reduced to clustering", () => {
    expect(matchTerms("What is K-means clustering used for?")).toEqual(["means", "clustering"]);
  });

  it("drops filler words", () => {
    expect(matchTerms("Can you please define classification simply?")).toEqual(["classification"]);
  });
});

describe("significantTerms", () => {
  it("keeps machine and learning for web relevance", () => {
    expect(significantTerms("What is machine learning")).toContain("machine");
    expect(significantTerms("What is machine learning")).toContain("learning");
  });
});

describe("expandQuery", () => {
  it("spells out SVM and KNN for full-text search", () => {
    expect(expandQuery("How does SVM work?")).toContain("Support Vector Machine");
    expect(expandQuery("How does KNN work?")).toContain("K-nearest neighbors");
    expect(expandQuery("What is PCA?")).toContain("Principal Component Analysis");
  });

  it("leaves ordinary questions untouched", () => {
    expect(expandQuery("What is clustering?")).toBe("What is clustering?");
  });
});

describe("applyPolarity", () => {
  const supervised = chunk({ id: 1, documentSlug: "supervised-machine-learning" });
  const unsupervised = chunk({
    id: 2,
    documentSlug: "unsupervised-machine-learning",
    heading: "Unsupervised Machine Learning",
  });
  const advantages = chunk({ id: 3, heading: "Advantages" });
  const disadvantages = chunk({ id: 4, heading: "Disadvantages" });

  it("drops supervised chunks from an unsupervised question", () => {
    const kept = applyPolarity("Explain unsupervised learning", [supervised, unsupervised]);
    expect(kept.map((row) => row.documentSlug)).toEqual(["unsupervised-machine-learning"]);
  });

  it("does not drop anything for a comparison question", () => {
    const kept = applyPolarity("Difference between supervised and unsupervised learning", [
      supervised,
      unsupervised,
    ]);
    expect(kept).toHaveLength(2);
  });

  it("keeps only the matching advantages section", () => {
    expect(applyPolarity("What are the disadvantages?", [advantages, disadvantages])).toEqual([
      disadvantages,
    ]);
  });

  it("does not filter when both are asked for", () => {
    expect(
      applyPolarity("Advantages and disadvantages of supervised learning", [
        advantages,
        disadvantages,
      ]),
    ).toHaveLength(2);
  });
});

describe("excerpt", () => {
  it("returns short content unchanged", () => {
    expect(excerpt("short text")).toBe("short text");
  });

  it("truncates long content on a word boundary with an ellipsis", () => {
    const result = excerpt("word ".repeat(200), 80);
    expect(result.endsWith("…")).toBe(true);
    expect(result.length).toBeLessThanOrEqual(82);
  });
});

describe("parseJsonObject", () => {
  it("parses plain JSON", () => {
    expect(parseJsonObject<{ grounded: boolean }>('{"grounded":true}')).toEqual({
      grounded: true,
    });
  });

  it("parses fenced JSON", () => {
    expect(parseJsonObject<{ answer: string }>('```json\n{"answer":"ok"}\n```')).toEqual({
      answer: "ok",
    });
  });

  it("parses JSON wrapped in prose", () => {
    expect(parseJsonObject<{ answer: string }>('Here it is: {"answer":"ok"} hope it helps')).toEqual({
      answer: "ok",
    });
  });

  it("throws when there is no JSON object", () => {
    expect(() => parseJsonObject("no json here")).toThrow();
  });
});

describe("prompts", () => {
  it("labels each excerpt with its pages and heading", () => {
    const prompt = groundedUser(
      "What is supervised learning?",
      [chunk({ pageStart: 2, pageEnd: 3, heading: "Working of Supervised Machine Learning" })],
    );
    expect(prompt).toContain("pages 2-3");
    expect(prompt).toContain("Working of Supervised Machine Learning");
    expect(prompt).toContain("What is supervised learning?");
  });

  it("includes the Wikipedia reference when available", () => {
    const prompt = outsideUser("What is reinforcement learning?", {
      title: "Reinforcement learning",
      extract: "An agent learns from rewards.",
      url: "https://en.wikipedia.org/wiki/Reinforcement_learning",
    });
    expect(prompt).toContain("Reinforcement learning");
    expect(prompt).toContain("An agent learns from rewards.");
    expect(prompt).toContain("https://en.wikipedia.org/wiki/Reinforcement_learning");
  });

  it("omits the reference when none was found", () => {
    expect(outsideUser("What is reinforcement learning?")).not.toContain("Reference from Wikipedia");
  });
});
