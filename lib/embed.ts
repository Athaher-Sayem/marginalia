import { getEmbeddingSettings, type EmbeddingSettings } from "./env";
import { HttpError } from "./errors";
import { collapseWhitespace } from "./normalize";

type EmbeddingResponse = {
  data?: { index: number; embedding: number[] }[];
  usage?: { prompt_tokens?: number };
};

export type EmbeddingResult = {
  vectors: number[][];
  dimensions: number;
  tokens: number;
};

const BATCH_SIZE = 32;

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS = [700, 1800];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function embedBatch(
  inputs: string[],
  settings: EmbeddingSettings,
  attempt = 0,
): Promise<EmbeddingResult> {
  const body: Record<string, unknown> = {
    model: settings.model,
    input: inputs,
  };

  // Omitting `dimensions` returns the model's full-size vector (4096).
  if (process.env.EMBEDDING_DIMENSIONS?.trim()) {
    body.dimensions = settings.dimensions;
  }

  let response: Response;
  try {
    response = await fetch(`${settings.baseUrl}/openai/v1/embeddings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": settings.userAgent,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    console.error("embedding request failed", error);
    throw new HttpError(502, "The notes could not be indexed right now. Please try again.");
  }

  if (!response.ok) {
    if ((response.status === 429 || response.status >= 500) && attempt < MAX_ATTEMPTS - 1) {
      await delay(RETRY_DELAYS[attempt] ?? 1800);
      return embedBatch(inputs, settings, attempt + 1);
    }
    const detail = await response.text().catch(() => "");
    console.error(`embedding error ${response.status}: ${detail.slice(0, 300)}`);
    throw new HttpError(502, "The notes could not be indexed right now. Please try again.");
  }

  const payload = (await response.json()) as EmbeddingResponse;
  const data = (payload.data ?? []).slice().sort((a, b) => a.index - b.index);

  if (data.length !== inputs.length) {
    throw new HttpError(502, "The embedding service returned an incomplete result.");
  }

  for (const item of data) {
    if (!Array.isArray(item.embedding) || item.embedding.length !== settings.dimensions) {
      throw new HttpError(
        502,
        `The embedding model returned ${item.embedding?.length ?? 0} dimensions instead of ${settings.dimensions}.`,
      );
    }
  }

  return {
    vectors: data.map((item) => item.embedding),
    dimensions: settings.dimensions,
    tokens: payload.usage?.prompt_tokens ?? 0,
  };
}

export async function embedTexts(inputs: string[]): Promise<EmbeddingResult> {
  const settings = getEmbeddingSettings();
  const clean = inputs.map((input) => collapseWhitespace(input)).filter(Boolean);

  if (clean.length === 0) {
    throw new HttpError(400, "There is nothing to embed.");
  }

  const vectors: number[][] = [];
  let tokens = 0;
  let dimensions = settings.dimensions;

  for (let index = 0; index < clean.length; index += BATCH_SIZE) {
    const batch = clean.slice(index, index + BATCH_SIZE);
    const result = await embedBatch(batch, settings);
    vectors.push(...result.vectors);
    tokens += result.tokens;
    dimensions = result.dimensions;
  }

  return { vectors, dimensions, tokens };
}

export async function embedQuery(text: string): Promise<{
  vector: number[];
  tokens: number;
  dimensions: number;
}> {
  const result = await embedTexts([text]);
  const vector = result.vectors[0];
  if (!vector) {
    throw new HttpError(502, "The question could not be embedded.");
  }
  return { vector, tokens: result.tokens, dimensions: result.dimensions };
}
