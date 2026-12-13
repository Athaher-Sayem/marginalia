import { HttpError } from "./errors";

export type LlmSettings = {
  apiKey: string;
  baseUrl: string;
  model: string;
  wikiUserAgent: string;
};

export function getLlmSettings(): LlmSettings {
  const apiKey = process.env.OPENCODE_API_KEY?.trim();
  if (!apiKey) {
    throw new HttpError(503, "The answer service is not configured yet.");
  }

  return {
    apiKey,
    baseUrl: (process.env.OPENCODE_BASE_URL ?? "https://opencode.ai/inference/go").replace(/\/+$/, ""),
    model: process.env.OPENCODE_MODEL?.trim() || "deepseek-v4.1-flash",
    wikiUserAgent:
      process.env.WIKI_USER_AGENT?.trim() || "Marginalia/1.0 (academic project)",
  };
}
