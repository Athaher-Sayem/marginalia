# Deployment

Target: Supabase Free + Vercel Hobby. Live: <https://marginalia-henna.vercel.app>

## 1. Supabase

1. Create a project at [supabase.com](https://supabase.com). Choose a region close
   to your visitors. This project uses **Sydney (`ap-southeast-2`)**.
2. Open **Connect** and copy the **connection pooling** string on port `6543`
   (transaction mode). The direct `db.<ref>.supabase.co` host is IPv6-only on new
   projects and will not work from Vercel.
3. Put it in `.env.local`:

```ini
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-1-ap-southeast-2.pooler.supabase.com:6543/postgres
DATABASE_SSL=require
```

4. Create the schema:

```bash
npm run apply-schema
```

This enables pgvector, creates `documents`, `chunks`, `queries`, `rate_limits`,
the two rate-limit functions, and removes any legacy answer-cache objects.

## 2. Model key

Create a personal API key in the OpenCode console and add it to `.env.local`:

```ini
OPENCODE_API_KEY=oc_sk_...
OPENCODE_BASE_URL=https://opencode.ai/inference/go
OPENCODE_MODEL=deepseek-v4.1-flash
```

The same key is used for embeddings. Confirm both:

```bash
npx tsx scripts/list-models.ts
```

You should see `deepseek-v4.1-flash`, `qwen3-embedding-8b` and
`text-embedding-3-small`.

## 3. Extract and embed the PDFs

```bash
npm run extract     # PDF pages → data/raw
npm run chunks      # 16 sections → data/chunks.json
npm run seed        # Qwen3 embeddings → Supabase
```

`seed` will not finish unless it receives 16 vectors at 4096 dimensions. It prints
the embedding token count.

## 4. Verify locally

```bash
npm run dev
```

- `http://localhost:3000/api/health` → `sections: 16, embedded: 16`
- “What is supervised learning?” → structured answer, inline citations, source
  cards on the right
- Click a `[1]` citation → the matching source card selects and the panel scrolls
- Click **View in PDF** → the real PDF opens at the cited page
- “What is Wikipedia?” or “What wikipidia ?” → outside answer with a Wikipedia
  title, excerpt and link in the Sources panel
- “What is the capital of France?” / “Who won the world cup in 2022?” → outside
  answers with their Wikipedia source cards
- “What is the stock price of Apple today?” → states there is no live access;
  no invented price
- A question about the two PDFs → structured answer with inline citations

The two source PDFs are committed in `public/pdfs/` and are served by the app.
If you replace the source PDFs, re-run `extract → chunks → seed` and copy the new
files into `public/pdfs/` with the same slugs:
`supervised-machine-learning.pdf` and `unsupervised-machine-learning.pdf`.

Run the interaction suite with the dev server running:

```bash
npx playwright install chromium
npm run ui-check
```

It checks the two-column layout, citation↔source selection, sticky panel, real
PDF href, external Wikipedia card, mobile collapse, loading state and
error/retry (28 checks).

## 5. GitHub

```bash
git init -b main
git add .
git commit -m "feat: full-context structured RAG"
gh repo create marginalia --public --source=. --push
```

Never commit `.env.local`. If a key was ever committed, rotate it.

## 6. Vercel

1. **Add New → Project**, import the repository.
2. Framework preset: Next.js. Build and output are detected.
3. Add environment variables for **Production**:

| Name | Value |
|---|---|
| `OPENCODE_API_KEY` | your `oc_sk_...` key |
| `OPENCODE_BASE_URL` | `https://opencode.ai/inference/go` |
| `OPENCODE_MODEL` | `deepseek-v4.1-flash` |
| `DATABASE_URL` | the Supabase pooler URL |
| `DATABASE_SSL` | `require` |
| `WIKI_USER_AGENT` | `Marginalia/1.0 (academic project)` |
| `SCOPE_THRESHOLD` | `0.44` (optional, default is 0.44) |
| `REASONING_EFFORT` | `none` (optional, default is none) |
| `EMBEDDING_MODEL` | `qwen3-embedding-8b` (optional) |
| `RATE_VISITOR_LIMIT` | `20` (optional) |
| `RATE_GLOBAL_LIMIT` | `300` (optional) |

4. Deploy. `vercel.json` pins functions to `syd1`. Hobby allows one function
   region; if your database is elsewhere, change both.
5. Open `https://<project>.vercel.app/api/health` and confirm
   `sections: 16, embedded: 16`.

## 7. Upgrading the existing database

The first deployment used a cache-first schema. The upgrade path is:

1. Apply `supabase/migrate-add-embeddings.sql` (additive; the old site keeps
   working).
2. Run `npm run seed` to embed the sections.
3. Deploy the new code.
4. Run `npm run apply-schema` once to drop `qa_cache`, the old search functions
   and the legacy `queries` columns.
5. Verify `/api/health` and ask one PDF and one outside question.

For a new project, step 1 and 4 collapse into the single `apply-schema` command.

## 8. Keep the free database awake

Supabase Free projects pause after 7 days without activity. The included workflow
pings the health endpoint every three days.

1. GitHub → **Settings → Secrets and variables → Actions → Variables**.
2. Add `APP_URL` = `https://<project>.vercel.app`.
3. Run the workflow manually once to verify.

## 9. Rotating the model key

1. Update Vercel’s `OPENCODE_API_KEY` and redeploy.
2. Update `.env.local` for local work.
3. Revoke the old key in the OpenCode console.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `getaddrinfo ENOTFOUND db.<ref>` | IPv6-only direct host | Use the pooler URL on port 6543 |
| 503 “answer service is not configured” | `OPENCODE_API_KEY` missing | Add it and redeploy |
| 502 “could not be verified” | Model quotes failed validation twice | Retry; if persistent, lower `SCOPE_THRESHOLD` or check the prompt |
| Every answer takes 10–20 s | Reasoning is enabled | Set `REASONING_EFFORT=none` |
| A PDF topic goes to Wikipedia | Scope score below threshold | Lower `SCOPE_THRESHOLD` slightly, e.g. 0.42 |
| A safe outside question is declined | The model still marks it `offtopic` | Check `OUTSIDE_SYSTEM`; only unsafe, illegal, private or unanswerable requests should decline |
| Embedding 429 | Inference service overloaded | The client retries; the pipeline also has a full-corpus fallback |
| First request after a week slow | Supabase paused | Open the dashboard; keepalive prevents it |
| 429 daily quota | `RATE_GLOBAL_LIMIT` hit | Wait for the window or raise the limit |

## Free-tier limits

- **Vercel Hobby** caps function duration; the ask route requests 60 s. Normal
  answers take 5–8 s.
- **Supabase Free** 500 MB database, pauses when idle.
- **OpenCode Go** is designed for coding-agent traffic. This app is rate-limited;
  for heavy public traffic, move `lib/llm.ts` to a dedicated provider.
