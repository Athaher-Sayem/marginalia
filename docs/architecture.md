# Architecture

## Request flow

```mermaid
flowchart TD
    A[Visitor] -->|POST /api/ask| B[Validate 3-300 chars]
    B --> C[Rate limits<br/>20 / visitor / hour<br/>300 / day global]
    C --> D{Cache match?<br/>200 fixed Q&A}
    D -->|score >= 0.52| E[Cached answer + exact PDF quote<br/>0 tokens]
    D -->|miss| F[Keyword retrieval<br/>top 3 of 16 sections]
    F -->|sections found| G[DeepSeek V4.1 Flash<br/>grounded JSON]
    G -->|grounded| H[Answer + page citations<br/>~860 tokens]
    G -->|not grounded| I[Outside path]
    F -->|nothing found| I
    I --> J[Wikipedia lookup]
    J -->|relevant title| K[Answer + source link<br/>~400 tokens]
    J -->|no relevant title| L[General knowledge<br/>~250 tokens]
    L -->|off-topic| M[Polite decline]
    K -->|off-topic| M
```

Every answer carries a label: `From your PDFs`, `Outside the PDFs · Wikipedia`,
`Outside the PDFs · general knowledge`, or `Outside scope`.

## The three cost tiers

### 1. Cache (zero tokens)

200 entries are generated ahead of time and reviewed against the source text:
70 canonical answers and 130 natural rephrasings. Each carries its exact quote
and page. At runtime the question is normalised and scored:

```
score = 0.40 × trigram_similarity
      + 0.45 × query_stem_coverage
      + 0.15 × cached_stem_precision
```

A hit requires at least one shared stem and a score of 0.52. Trigram similarity
alone cannot distinguish “supervised” from “unsupervised”; a SQL polarity guard
rejects cross-family matches before scoring.

`query_stem_coverage` is the key change from naive matching: “supervised learning
meaning” still matches “What is supervised learning?” because only *supervised*
carries signal in a corpus where every question is about machine learning.

### 2. Section retrieval (small prompt)

The 16 sections are 19–229 tokens each. Full-text search ranks them with
`ts_rank_cd`. If the AND query finds nothing, an any-term fallback requires at
least two matching significant words before a section is trusted. The model sees
only the top 3 sections, never the whole PDF, and must return:

```json
{ "grounded": true, "answer": "..." }
```

If `grounded` is false, the request moves to the outside path. Abbreviations are
expanded before search (`SVM → Support Vector Machine`, `KNN → K-nearest
neighbors`, `PCA → Principal Component Analysis`).

### 3. Outside

Wikipedia is searched with no API key. A result is accepted only if the article
**title** shares a meaningful term with the question, which prevents a vague page
from being presented as a source. If no article qualifies, the model answers from
general knowledge; either way the UI labels it as outside the PDFs. A scope check
declines questions that are not about machine learning at all.

## Data model

| Table | Purpose |
|---|---|
| `documents` | The two source PDFs |
| `chunks` | 16 sections with heading, page range, generated `tsvector` |
| `qa_cache` | 200 questions, answers, citations, generated stems |
| `queries` | Route, cache score, tokens, latency (for the report) |
| `rate_limits` | Atomic per-visitor and global counters |

All tables have RLS enabled with no policies. Public API roles have no grants.
The application connects server-side through the Supabase pooler.

## Why no embeddings

The corpus is ~2,364 tokens across two articles. Keyword + curated variants reach
100% of the 30-question routing set, and every cache hit is free with no embedding
call. The Go subscription also exposes `text-embedding-3-small` and
`qwen3-embedding-8b`, so dense retrieval can be added later without changing the
API shape: add a vector column, backfill chunks, and blend cosine similarity into
`score`. For this corpus the added runtime call would cost more latency than the
accuracy it buys.

## Failure behaviour

| Failure | Result |
|---|---|
| Model key missing | Cache answers still work; other routes return a labelled 503 |
| Wikipedia unreachable | Falls back to general knowledge, label changes |
| Malformed model JSON | Upstream error, no invented answer is shown |
| Database unreachable | `/api/health` returns 503; the page still renders |
| Rate limit exceeded | 429 with `Retry-After`, friendly message |

## Request lifecycle

- **Validation** — zod schema, 3–300 characters, whitespace collapsed.
- **Rate limiting** — one Postgres round trip increments both counters atomically.
- **Logging** — `after()` writes the query row without delaying the response.
- **Timeouts** — 25 s model, 6 s Wikipedia; route `maxDuration` is 30 s.
- **Prompt injection** — the question is declared untrusted in both system prompts;
  excerpts are data, not instructions.
