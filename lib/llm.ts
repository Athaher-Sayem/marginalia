import { randomUUID } from "node:crypto";
import { getLlmSettings } from "./env";
import { HttpError } from "./errors";

type ChatCompletionResponse = {
  choices?: { message?: { content?: string } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
};

export type LlmJsonResult<T> = {
  data: T;
  tokensIn: number;
  tokensOut: number;
};

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Parse the first JSON object in a model response. Models occasionally wrap
 * JSON in prose or fences even when asked for JSON only.
 */
export function parseJsonObject<T>(raw: string): T {
  const trimmed = raw.trim();
  const direct = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = direct?.[1] ?? trimmed;

  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("Model response did not contain a JSON object");
  }

  return JSON.parse(candidate.slice(start, end + 1)) as T;
}

/**
 * Call OpenCode Go's OpenAI-compatible chat endpoint with a stable session id
 * (required by Go) and a JSON response format.
 */
export async function chatJson<T>(options: {
  system: string;
  user: string;
  sessionId: string;
  maxTokens?: number;
}): Promise<LlmJsonResult<T>> {
  const settings = getLlmSettings();
  const sessionId = /^[a-zA-Z0-9_-]{3,80}$/.test(options.sessionId)
    ? options.sessionId
    : `srv_${randomUUID()}`;

  const body = {
    model: settings.model,
    messages: [
      { role: "system", content: options.system },
      { role: "user", content: options.user },
    ],
    temperature: 0.2,
    max_tokens: options.maxTokens ?? 400,
    response_format: { type: "json_object" },
  };

  let response: Response;
  try {
    response = await fetch(`${settings.baseUrl}/openai/v1/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "Marginalia/1.0 (academic RAG project)",
        "x-opencode-session": sessionId,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    });
  } catch (error) {
    console.error("model request failed", error);
    throw new HttpError(502, "The answer service did not respond in time. Please try again.");
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(`model error ${response.status}: ${detail.slice(0, 400)}`);
    if (response.status === 429) {
      throw new HttpError(429, "The answer service is busy. Please try again in a moment.");
    }
    if (response.status === 401 || response.status === 403) {
      throw new HttpError(502, "The answer service rejected its credentials.");
    }
    throw new HttpError(502, "The answer service returned an unexpected response.");
  }

  const payload = (await response.json()) as ChatCompletionResponse;
  const content = payload.choices?.[0]?.message?.content ?? "";
  if (!content) {
    throw new HttpError(502, "The answer service returned an empty answer.");
  }

  let data: T;
  try {
    data = parseJsonObject<T>(content);
  } catch (error) {
    console.error("could not parse model JSON", error, content.slice(0, 300));
    throw new HttpError(502, "The answer service returned a malformed answer.");
  }

  return {
    data,
    tokensIn: payload.usage?.prompt_tokens ?? estimateTokens(options.system + options.user),
    tokensOut: payload.usage?.completion_tokens ?? estimateTokens(content),
  };
}
