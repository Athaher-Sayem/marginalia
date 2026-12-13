# Marginalia

**Live:** https://marginalia-henna.vercel.app

A small, cost-aware RAG reader for two machine learning PDFs. It answers from the
notes first, and says clearly when an answer comes from outside them.

![Marginalia desktop](docs/screenshots/home-desktop-answer.png)

**Live behaviour**

| Route | What happens | Tokens |
|---|---|---|
| Cache hit | One of 200 pre-built Q&A pairs answers instantly | **0** |
| From the PDFs | Top 3 sections are sent to the model; the answer cites the page | ~860 |
| Outside the PDFs | Wikipedia reference, or general knowledge, clearly labelled | ~250–450 |
| Off-topic | A polite decline, no answer invented | ~250 |

Evaluation: **30/30 routing cases correct**, **93% fewer tokens** than sending both
PDFs on every question. See [`eval/report.md`](eval/report.md).

## Stack

- **Next.js 16** (App Router, TypeScript) on Vercel
- **Supabase Postgres** with `pg_trgm` full-text and trigram search
- **OpenCode Go** (`deepseek-v4.1-flash`) through its OpenAI-compatible endpoint
- **Wikipedia** REST API for free, key-less outside references
- No vector database, no client-side API keys, no paid search service

## How it works

```
question
  → validate (3–300 chars) + two rate limits (visitor/hour, global/day)
  → cache: stem coverage + trigram similarity over 200 Q&A pairs
      strong match → answer + exact PDF quote           0 tokens
  → retrieval: Postgres full-text over 16 sections
      top 3 → model answers only from those sections
          grounded    → answer + page citation
          not grounded → outside path
  → outside: Wikipedia if a relevant article exists,
      otherwise general knowledge; off-topic questions declined
```

Two guards matter:

1. **Polarity guard** in SQL prevents “supervised” questions from matching an
   “unsupervised” answer, and advantages from matching disadvantages.
2. **Stem coverage** stops filler words (“machine learning”, “meaning”) from
   diluting an otherwise exact cache match.

Full details: [`docs/architecture.md`](docs/architecture.md).

## Run locally

Requires Node 20+.

```bash
npm install
cp .env.example .env.local     # then fill it in
```

`.env.local`:

```ini
OPENCODE_API_KEY=oc_sk_...
OPENCODE_BASE_URL=https://opencode.ai/inference/go
OPENCODE_MODEL=deepseek-v4.1-flash

# Supabase Supavisor pooler, port 6543 (transaction mode)
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@<region>.pooler.supabase.com:6543/postgres
DATABASE_SSL=require

WIKI_USER_AGENT=Marginalia/1.0 (academic project)
```

Then create and fill the database:

```bash
npm run check-db       # connectivity check
npm run apply-schema   # tables, functions, indexes, RLS
npm run extract        # PDF → cleaned pages (data/raw)
npm run chunks         # headings → 16 sections (data/chunks.json)
npm run seed           # verifies quotes, inserts 200 Q&A rows
npm run dev            # http://localhost:3000
```

`seed` refuses to write unless all 200 questions are unique and every citation
quote exists verbatim in the section it points to.

## Scripts

| Script | Purpose |
|---|---|
| `npm run check-db` | Verify the database connection |
| `npm run apply-schema` | Apply `supabase/schema.sql` (idempotent) |
| `npm run extract` | Extract and clean both PDFs page by page |
| `npm run chunks` | Split into heading-based sections |
| `npm run seed` | Verify and load 200 Q&A pairs + 16 sections |
| `npm run eval` | Golden-set routing evaluation → `eval/report.md` |
| `npm test` | 22 unit tests for matching, guards, parsing, prompts |
| `npm run build` | Production build |

## Project layout

```
app/
  page.tsx                 the page
  api/ask/route.ts         the only answer endpoint
  api/health/route.ts      database ping (also used by keepalive cron)
components/AskPanel.tsx    input, examples, result card
lib/
  cache.ts  retrieval.ts   the two retrieval layers
  llm.ts  wiki.ts          model and Wikipedia clients
  guard.ts  normalize.ts   validation, rate limits, matching helpers
  prompts.ts  db.ts        prompts and pooled Postgres client
scripts/                   extraction, chunking, seeding, evaluation
data/qa-*.json             the 200 reviewed Q&A entries (source of truth)
supabase/schema.sql        tables, RPC functions, RLS
eval/golden.json           30-question routing set
docs/                      architecture, cost, deployment, report notes
```

## Deployment

Short version: create a Supabase project, run `apply-schema` + `seed` against it,
import this repository into Vercel, add the environment variables, and deploy.
The included `vercel.json` pins functions to **`syd1`** so they sit next to the
Sydney database.

Complete instructions: [`docs/deployment.md`](docs/deployment.md).

## Cost

The corpus is ~2,364 tokens. Sending it on every question would cost ~2,584 tokens
per ask. The cache makes repeat questions free; section retrieval keeps misses
small. On the 30-question evaluation set: **77,520 → 5,464 tokens (93% saved)**.

Details and assumptions: [`docs/cost-analysis.md`](docs/cost-analysis.md).

## Known limits

- The cache is **fixed at 200 entries** by design; it does not learn from new
  questions. Add variants to `data/qa-*.json` and re-seed to extend it.
- Retrieval is keyword-based by choice. Heavy paraphrase or typos outside the
  cached variants can miss and fall through to the model’s general knowledge.
- Free Supabase projects pause after 7 days of inactivity. A GitHub Actions
  keepalive workflow is included.
- OpenCode Go is intended for coding-agent traffic. This app sends modest,
  rate-limited traffic; for a heavily public deployment, move `lib/llm.ts` to a
  dedicated LLM provider.

## Security

- The model key and database URL exist only server-side; nothing is prefixed
  `NEXT_PUBLIC_`.
- All tables have RLS enabled with no policies, and the `anon` / `authenticated`
  roles have no grants. The app connects with the owner role from the server.
- IPs are hashed with a salt before rate-limit storage; raw IPs are never stored.
- The database password and API key live in `.env.local`, which is gitignored.
