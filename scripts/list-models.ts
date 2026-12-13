import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const key = process.env.OPENCODE_API_KEY;
const base = (process.env.OPENCODE_BASE_URL ?? "https://opencode.ai/inference/go").replace(/\/+$/, "");

if (!key) throw new Error("OPENCODE_API_KEY missing");

const response = await fetch(`${base}/v1/models`, {
  headers: {
    Authorization: `Bearer ${key}`,
    "User-Agent": "Marginalia/1.0 (academic RAG project)",
  },
});

if (!response.ok) {
  console.error(`models request failed: ${response.status}`);
  console.error((await response.text()).slice(0, 300));
  process.exit(1);
}

const payload = (await response.json()) as {
  data?: { id: string; owned_by?: string }[];
};

const models = Array.isArray(payload.data)
  ? (payload.data as { id: string; owned_by?: string }[])
  : [];

console.log(`models available: ${models.length}`);
for (const model of models) {
  const id = model.id.toLowerCase();
  if (
    id.includes("deepseek") ||
    id.includes("embed") ||
    id.includes("qwen3-emb") ||
    id.includes("gemini-emb")
  ) {
    console.log(`  ${model.id}${model.owned_by ? `  (${model.owned_by})` : ""}`);
  }
}
