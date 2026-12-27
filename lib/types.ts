export type Citation = {
  document: string;
  page: number;
  pageEnd?: number;
  heading: string;
  quote: string;
};

export type OutsideSource = {
  title: string;
  excerpt: string;
  url: string;
  provider: "wikipedia";
};

export type SectionMatch = {
  id: number;
  documentSlug: string;
  documentTitle: string;
  heading: string;
  pageStart: number;
  pageEnd: number;
  content: string;
  score: number;
};

export type AnswerScope = "pdf" | "outside" | "offtopic";

export type AnswerRoute = "pdf" | "wiki" | "model" | "offtopic" | "not_found";

export type AnswerBlock =
  | { kind: "points"; heading?: string; items: string[] }
  | { kind: "steps"; heading?: string; items: string[] }
  | { kind: "text"; heading?: string; text: string }
  | { kind: "table"; heading?: string; columns: string[]; rows: string[][] };

export type StructuredAnswer = {
  scope: AnswerScope;
  summary: string;
  blocks: AnswerBlock[];
  note?: string;
};

export type AskMeta = {
  scopeScore: number;
  scopeFallback: boolean;
  tokensIn: number;
  tokensOut: number;
  embeddingTokens: number;
  latencyMs: number;
  sectionsUsed: number;
};

export type AskResponse = {
  route: AnswerRoute;
  answer: StructuredAnswer;
  citations: Citation[];
  sourceUrl?: string;
  outsideSource?: OutsideSource;
  meta: AskMeta;
};
