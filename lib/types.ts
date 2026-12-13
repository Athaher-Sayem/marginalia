export type Citation = {
  document: string;
  page: number;
  pageEnd?: number;
  heading: string;
  quote: string;
};

export type AnswerRoute = "cache" | "pdf" | "wiki" | "model" | "offtopic";

export type AskMeta = {
  cached: boolean;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  cacheScore?: number;
  chunksUsed: number;
};

export type AskResponse = {
  route: AnswerRoute;
  answer: string;
  citations: Citation[];
  sourceUrl?: string;
  meta: AskMeta;
};

export type RetrievedChunk = {
  id: number;
  documentSlug: string;
  documentTitle: string;
  heading: string;
  pageStart: number;
  pageEnd: number;
  content: string;
  rank: number;
};

export type CacheHit = {
  id: number;
  question: string;
  answer: string;
  citations: Citation[];
  score: number;
};
