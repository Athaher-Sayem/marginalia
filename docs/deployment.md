# Deployment

Target: Supabase Free + Vercel Hobby, no paid services.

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

4. Apply the schema and load the content:

```bash
npm run apply-schema
npm run extract
npm run chunks
npm run seed
```

`seed` verifies all 200 questions and every citation quote before writing.

## 2. Model key

Create a personal API key in the OpenCode console and add it to `.env.local`:

```ini
OPENCODE_API_KEY=oc_sk_...
OPENCODE_BASE_URL=https://opencode.ai/inference/go
OPENCODE_MODEL=deepseek-v4.1-flash
```

Confirm access:

```bash
npx tsx scripts/list-models.ts
```

## 3. Verify locally

```bash
npm run dev
```

- `http://localhost:3000/api/health` should report `chunks: 16, cache: 200`.
- Ask “What is supervised learning?” → badge **From your PDFs**, 0 tokens.
- Ask “What is reinforcement learning?” → badge **Outside the PDFs · Wikipedia**.
- Ask “Who won the world cup?” → **Outside scope**.

## 4. GitHub

```bash
git init -b main
git add .
git commit -m "feat: marginalia PDF reader with cached RAG"
gh repo create marginalia --public --source=. --push
```

Never commit `.env.local`. It is already gitignored. If a key was ever committed,
rotate it in the OpenCode console.

## 5. Vercel

1. **Add New → Project**, import the GitHub repository.
2. Framework preset: Next.js. Build command and output are detected automatically.
3. Add environment variables for **Production** (and Preview if you want):

| Name | Value |
|---|---|
| `OPENCODE_API_KEY` | your `oc_sk_...` key |
| `OPENCODE_BASE_URL` | `https://opencode.ai/inference/go` |
| `OPENCODE_MODEL` | `deepseek-v4.1-flash` |
| `DATABASE_URL` | the Supabase pooler URL |
| `DATABASE_SSL` | `require` |
| `WIKI_USER_AGENT` | `Marginalia/1.0 (academic project)` |
| `CACHE_MIN_SCORE` | `0.52` (optional) |
| `RATE_VISITOR_LIMIT` | `20` (optional) |
| `RATE_GLOBAL_LIMIT` | `300` (optional) |

4. Deploy. `vercel.json` pins functions to `syd1`. If your database is in another
   region, change both the database region and this value; Hobby allows one
   function region.
5. Open `https://<project>.vercel.app/api/health` and confirm `ok: true`.

## 6. Keep the free database awake

Supabase free projects pause after 7 days without activity. The included workflow
pings the health endpoint every three days.

1. In GitHub: **Settings → Secrets and variables → Actions → Variables**.
2. Add `APP_URL` = `https://<project>.vercel.app`.
3. The workflow `.github/workflows/keepalive.yml` runs on schedule and can be
   triggered manually with **Run workflow**.

## 7. Rotating the model key

The key can be replaced without touching code:

1. Update Vercel’s `OPENCODE_API_KEY` and redeploy (or trigger a new deployment).
2. Update `.env.local` for local work.

Check that the old key is revoked in the OpenCode console.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `getaddrinfo ENOTFOUND db.<ref>...` | IPv6-only direct host | Use the pooler URL on port 6543 |
| 503 “answer service is not configured” | `OPENCODE_API_KEY` missing | Add it to the environment and redeploy |
| 429 daily quota | `RATE_GLOBAL_LIMIT` hit | Wait for the window to reset, or raise the limit |
| First request slow after a week | Supabase project paused | Open the dashboard to resume; keepalive prevents it |
| Wikipedia never returns a source | No article title matched | Expected; the answer falls back to general knowledge |
| Answers say “outside” for PDF topics | Retrieval missed the section | Add a cached variant in `data/qa-*.json`, re-run `npm run seed` |

## Free-tier limits to know

- **Vercel Hobby** caps function duration; the route requests 30 s. Answers are
  short, so the normal path is far below it.
- **Supabase Free** has 500 MB database and pauses when idle.
- **OpenCode Go** is designed for coding-agent traffic. This app keeps traffic
  low with rate limits. For a heavily advertised public link, move `lib/llm.ts`
  to a dedicated provider and keep the rest unchanged.
