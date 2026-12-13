import { HttpError } from "./errors";

const DEFAULT_BASE = "https://opencode.ai/inference/go";
const DEFAULT_USER_AGENT = "Marginalia/1.0 (academic RAG project)";

export type LlmSettings = {
  apiKey: string;
  baseUrl: string;
  model: string;
  wikiUserAgent: string;
  userAgent: string;
};

export type EmbeddingSettings = {
  apiKey: string;
  baseUrl: string;
  model: string;
  dimensions: number;
  userAgent: string;
};

function apiKey(): string {
  const key = process.env.OPENCODE_API_KEY?.trim();
  if (!key) {
    throw new HttpError(503, "The answer service is not configured yet.");
  }
  return key;
}

function baseUrl(): string {
  return (process.env.OPENCODE_BASE_URL ?? DEFAULT_BASE).replace(/\/+$/, "");
}

export function getLlmSettings(): LlmSettings {
  return {
    apiKey: apiKey(),
    baseUrl: baseUrl(),
    model: process.env.OPENCODE_MODEL?.trim() || "deepseek-v4.1-flash",
    wikiUserAgent: process.env.WIKI_USER_AGENT?.trim() || DEFAULT_USER_AGENT,
    userAgent: process.env.APP_USER_AGENT?.trim() || DEFAULT_USER_AGENT,
  };
}

export function getEmbeddingSettings(): EmbeddingSettings {
  const explicitDimensions = process.env.EMBEDDING_DIMENSIONS?.trim();

  return {
    apiKey: apiKey(),
    baseUrl: baseUrl(),
    model: process.env.EMBEDDING_MODEL?.trim() || "qwen3-embedding-8b",
    dimensions: explicitDimensions ? Number(explicitDimensions) : 4096,
    userAgent: process.env.APP_USER_AGENT?.trim() || DEFAULT_USER_AGENT,
  };
}
