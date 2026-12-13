import { randomUUID } from "node:crypto";
import { getLlmSettings } from "./env";
import { HttpError } from "./errors";

type ChatCompletionResponse = {
  choices?: { message?: { content?: string } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
};

export type LlmJsonResult<T> = {
  data: T;
  tokensIn: number;
  tokensOut: number;
};

type ChatOptions = {
  system: string;
  user: string;
  sessionId: string;
  maxTokens?: number;
  temperature?: number;
  responseSchema?: object;
};

let jsonSchemaSupported = true;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseJsonObject<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenced?.[1] ?? trimmed;

  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("Model response did not contain a JSON object");
  }

  return JSON.parse(candidate.slice(start, end + 1)) as T;
}

async function postCompletion(
  options: ChatOptions,
  settings: ReturnType<typeof getLlmSettings>,
  sessionId: string,
  useSchema: boolean,
): Promise<Response> {
  const body = {
    model: settings.model,
    messages: [
      { role: "system", content: options.system },
      { role: "user", content: options.user },
    ],
    temperature: options.temperature ?? 0.2,
    max_tokens: options.maxTokens ?? 1500,
    reasoning_effort: process.env.REASONING_EFFORT?.trim() || "none",
    response_format:
      useSchema && options.responseSchema
        ? {
            type: "json_schema",
            json_schema: {
              name: "marginalia_answer",
              strict: true,
              schema: options.responseSchema,
            },
          }
        : { type: "json_object" },
  };

  try {
    return await fetch(`${settings.baseUrl}/openai/v1/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": settings.userAgent,
        "x-opencode-session": sessionId,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
  } catch (error) {
    console.error("model request failed", error);
    throw new HttpError(502, "The answer service did not respond in time. Please try again.");
  }
}

export async function chatJson<T>(options: ChatOptions): Promise<LlmJsonResult<T>> {
  const settings = getLlmSettings();
  const sessionId = /^[a-zA-Z0-9_-]{3,80}$/.test(options.sessionId)
    ? options.sessionId
    : `srv_${randomUUID()}`;

  let useSchema = Boolean(options.responseSchema) && jsonSchemaSupported;
  let response = await postCompletion(options, settings, sessionId, useSchema);

  // Some gateways reject json_schema; fall back to json_object once.
  if (response.status === 400 && useSchema) {
    const detail = await response.text().catch(() => "");
    if (/json_schema|response_format|schema/i.test(detail)) {
      console.warn("json_schema rejected; falling back to json_object");
      jsonSchemaSupported = false;
      useSchema = false;
      response = await postCompletion(options, settings, sessionId, false);
    } else {
      console.error(`model error 400: ${detail.slice(0, 400)}`);
      throw new HttpError(502, "The answer service rejected the request.");
    }
  }

  if (response.status === 429 || response.status >= 500) {
    await delay(900);
    response = await postCompletion(options, settings, sessionId, useSchema);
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
    console.error("empty model answer", JSON.stringify(payload).slice(0, 1200));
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
    tokensIn: payload.usage?.prompt_tokens ?? 0,
    tokensOut: payload.usage?.completion_tokens ?? 0,
  };
}
