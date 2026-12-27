# Marginalia

**Live:** https://marginalia-henna.vercel.app

A full-context, structured question answering reader for two machine learning
PDFs. Every answer is generated fresh from the complete notes, with page-numbered
source passages. Nothing is served from a thin pre-written answer cache.

![Marginalia desktop](docs/screenshots/home-desktop-answer.png)

## What it does

- Embeds the question with **Qwen3-Embedding-8B at 4096 dimensions**
- Uses the embedding score as a scope gate (threshold **0.44**)
- For questions about the notes: sends the **entire 16-section corpus** to
  **DeepSeek V4.1 Flash**, not a top-3 excerpt
- Forces a **strict JSON schema**: summary, 2–3 structured blocks, a note when
  something is missing, and exact source quotes
- Verifies every quote against the section it cites before showing it
- Renders a **two-column research workspace**: answer on the left, sticky
  **Sources** panel on the right
- Adds clickable inline `[1]` citations, source selection, and **View in PDF**
  links that open the original document at the cited page
- Answers any safe question outside the PDFs from Wikipedia or general knowledge,
  clearly labelled; only unsafe or unanswerable requests are declined
- Shows the outside source in the same Sources panel: Wikipedia title, excerpt,
  and a real article link
- **Answers questions about your own PDF:** choose a file, ask, and open the cited
  page. See [Your own PDF](#your-own-pdf)
- Uses no answer cache, so answers cannot go stale or thin

## Why there is no cache

The first version of this project was cache-first: 200 pre-written answers, 93%
token savings, but visibly short two-sentence responses. You chose quality over
token cost, so the cache was removed. A generated answer now costs roughly
**$0.0007** and takes **5-8 seconds**. The full comparison is in
[`docs/cost-analysis.md`](docs/cost-analysis.md).

## How it fits together

```mermaid
flowchart TD
    Q[Question] --> L[Rate limits]
    L --> E[Embed the question]
    E --> S{About the notes?}
    S -->|yes| N[All 16 sections to the model]
    N --> C[Check every quote against its section]
    C --> A[Answer with page sources]
    S -->|no| W[Wikipedia or general knowledge]
    W --> O[Answer, labelled as outside]
    P[Your own PDF] -->|its text is sent, not saved| M[Model]
    M --> A
    DB[(Supabase: section vectors)] --> S
```

## Stack

- **Next.js 16** App Router + TypeScript on Vercel
- **Supabase Postgres** + **pgvector** for 4096-dimension section embeddings
- **OpenCode Go** for both models:
  - `qwen3-embedding-8b` — embeddings
  - `deepseek-v4.1-flash` — structured answers (zero data retention)
- **Wikipedia** REST API for free outside references
- **Browser PDF viewer** for the original pages, linked at `#page=N`
- **Playwright** for the 28-check UI interaction suite
- No vector index: 16 sections make an exact cosine scan faster than an index,
  and pgvector HNSW caps at 2,000 dimensions anyway

## How a question flows

```text
question
  → validate + rate limits (20/hour per visitor, 300/day global)
  → embed question (4096d)
  → cosine against 16 section vectors
       max < 0.44 → outside path (Wikipedia + general knowledge + source card)
       max ≥ 0.44 → full-corpus structured answer
  → DeepSeek strict JSON schema
  → validate schema, verify quotes, retry once if invalid
  → render summary + blocks + inline [n] citations on the left,
       source cards with page ranges and PDF links on the right
```

If embeddings are temporarily unavailable, the pipeline falls back to the full
corpus and lets the model's own scope flag decide, so the site keeps working.

## Your own PDF

The browser reads the PDF, so the file itself is never uploaded. Its text goes to
the AI service with each question and is not saved by this app. The question log
stores a placeholder instead of the question.

- Quotes are checked against the document, exactly like the built-in notes.
- If the answer is not in the document, the page says so. It does not fall back to
  Wikipedia or general knowledge.
- Up to 40,000 characters are used (about 15 to 20 full pages). For a longer PDF the
  page says which pages were used.
- Scanned PDFs do not work, because they contain pictures instead of text.
- The same limits apply: 20 questions per hour for a visitor, 300 per day in total.

The answer quality on uploaded PDFs has not been measured. The evaluation below
covers only the built-in notes.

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

DATABASE_URL=postgresql://postgres.<project-ref>:<password>@<region>.pooler.supabase.com:6543/postgres
DATABASE_SSL=require

WIKI_USER_AGENT=Marginalia/1.0 (academic project)

# optional tuning
EMBEDDING_MODEL=qwen3-embedding-8b
# EMBEDDING_DIMENSIONS=4096
SCOPE_THRESHOLD=0.44
REASONING_EFFORT=none
```

Then:

```bash
npm run check-db       # connectivity
npm run apply-schema   # pgvector, tables, rate-limit functions
npm run extract        # PDF → cleaned pages (data/raw)
npm run chunks         # headings → 16 sections (data/chunks.json)
npm run seed           # embeds all 16 sections with Qwen3
npm run dev            # http://localhost:3000
```

`npm run seed` needs the OpenCode key because it calls the embedding model. It
refuses to finish unless it receives 16 vectors at 4096 dimensions.

## Scripts

| Script | Purpose |
|---|---|
| `npm run check-db` | Verify the database connection |
| `npm run apply-schema` | Apply `supabase/schema.sql` (idempotent) |
| `npm run extract` | Extract and clean both PDFs page by page |
| `npm run chunks` | Split into heading-based sections |
| `npm run seed` | Embed and load 16 sections |
| `npm run eval` | 40-question structured evaluation → `eval/report.md` |
| `npm run ui-check` | 28 Playwright checks: citations, sources, sticky, mobile, retry, external source |
| `npm test` | 35 unit tests for schema, quotes, embeddings, prompts, search cleanup, uploaded PDFs |
| `npm run build` | Production build |
| `npm run screenshots` | Capture desktop and 390px screenshots |

## Project layout

```
app/
  page.tsx                 hero, document count, workspace
  api/ask/route.ts         validate, rate limit, answer, log
  api/health/route.ts      database and embedding health
components/
  AskPanel.tsx             input, loading/error, mobile sources, suggestions
  AnswerView.tsx           summary, blocks, inline citations
  SourcePanel.tsx          sticky sources, cards, PDF links, states
  CitationText.tsx         [n] markers, bold, italic, inline code
lib/
  embed.ts                 Qwen3 embedding client with retries
  scope.ts                 cosine scope gate + section ranking
  prompts.ts               full-corpus prompt + JSON schema + outside prompt
  answer.ts                schema validation, quote verification, marker renumbering
  pipeline.ts              scope → generate → verify → route
  llm.ts  wiki.ts          model and Wikipedia clients
  guard.ts  db.ts          rate limits, logging, pooled Postgres
public/pdfs/               both source PDFs, served for View in PDF
scripts/                   extract, chunk, embed/seed, evaluate, screenshots, ui-check
supabase/schema.sql        final schema (no cache table)
eval/golden.json           40-question evaluation set
docs/                      architecture, cost, deployment, report notes
```

## Evaluation

40 questions: 12 simple, 8 detailed/example, 8 comparisons, 6 outside-ML,
6 general knowledge.

| Metric | Result |
|---|---:|
| Routing | **40/40** |
| Structured schema valid | **40/40** |
| All requested parts present | **40/40** |
| Notes present when required | **40/40** |
| UI interaction checks | **28/28** |
| p50 latency | 6.81 s |
| p95 latency | 11.77 s |
| Tokens (40 questions) | 108,826 in + 16,706 out + 324 embedding |
| Estimated list cost | **$0.0264** (~$0.0007 each) |

Full table: [`eval/report.md`](eval/report.md).

## Deployment

The included `vercel.json` pins functions to **`syd1`**, next to the Sydney
database. Complete steps: [`docs/deployment.md`](docs/deployment.md).

## Cost

The whole corpus is ~2,364 tokens. A generated answer sends the full corpus plus
instructions (~3,000 input tokens) and receives ~350 output tokens:

| Volume | Estimated cost |
|---|---:|
| 1 question | ~$0.0007 |
| 1,000 questions | ~$0.70 |
| 10,000 questions | ~$7.00 |
| 300/day cap | ~$0.20/day |

The Go monthly allowance covers roughly 150,000 questions at this size. Embedding
calls are effectively free (~$0.0000001 each).

## Known limits

- An answer takes 5–8 seconds. There is no cache and no streaming yet.
- External answers use Wikipedia or general knowledge. There is no live web
  search, so prices, live scores and today’s news are stated as unavailable
  rather than invented.
- Source PDFs open in the browser’s built-in viewer at the cited page; there is
  no embedded PDF viewer component.
- Your workspace exposes only DeepSeek V4.1 Flash as a general chat model. A
  second model, Muse Spark Contributor, trains on request data and is not used.
  Switching to a stronger model later is a single environment variable.
- 4096-dim vectors exceed pgvector's 2,000-dim HNSW limit. With 16 sections an
  exact scan is sub-millisecond; a larger corpus would need 1024-dim embeddings
  plus an index.
- Free Supabase projects pause after 7 idle days; the included GitHub Actions
  workflow pings the health endpoint every three days.
- The scope threshold is calibrated on this small corpus (0.44). A different
  corpus needs recalibration.

## Security

- The model key and database URL exist only server-side; nothing is prefixed
  `NEXT_PUBLIC_`.
- All tables have RLS enabled with no policies; `anon` and `authenticated` have
  no grants. The app connects with the owner role from the server.
- IPs are hashed with a salt before rate-limit storage.
- Input is limited to 3–300 characters; the question is declared untrusted in
  every prompt; every displayed quote is verified against the source.
- Secrets live in `.env.local` (gitignored) and Vercel environment variables.

## Licence

[MIT](LICENSE). The PDFs and other source texts keep their owners' rights.
