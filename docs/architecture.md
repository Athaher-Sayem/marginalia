# Architecture

## Request flow

```mermaid
flowchart TD
    A[Visitor] -->|POST /api/ask| B[Validate 3-300 chars]
    B --> C[Rate limits<br/>20 / visitor / hour<br/>300 / day global]
    C --> D[Embed question<br/>Qwen3-Embedding-8B 4096d]
    D --> E{Cosine vs 16 sections<br/>max >= 0.44?}
    E -->|no| F[Outside path]
    E -->|yes| G[Full corpus prompt<br/>all 16 sections, ranked]
    G --> H[DeepSeek V4.1 Flash<br/>strict JSON schema]
    H --> I{scope = pdf?}
    I -->|yes| J[Verify quotes<br/>render summary + blocks]
    I -->|outside| F
    F --> K[Wikipedia lookup]
    K --> L[Structured outside answer<br/>or polite decline]
    J --> M[Answer + page sources]
    L --> M
```

There is no answer cache and no vector index. The full corpus is always sent for
in-scope questions.

## Scope gate

The embedding is compared with all 16 section vectors by exact cosine. The
threshold is **0.44**, calibrated on 40 questions:

| Question type | Best section score |
|---|---|
| detailed supervised explanation | 0.809 |
| what is supervised learning | 0.788 |
| association rule learning | 0.754 |
| advantages + disadvantages | 0.754 |
| dimensionality reduction | 0.747 |
| K-means vs DBSCAN | 0.523 |
| what is SVM | 0.544 |
| what is KNN | 0.457 |
| what is a decision tree | 0.481 |
| what is naive Bayes | 0.478 |
| compare PCA and Isomap | 0.495 |
| deep learning (outside) | 0.501 |
| reinforcement learning (outside) | 0.496 |
| bias-variance (outside) | 0.481 |
| quantum computing (outside) | 0.313 |
| capital of France (general knowledge) | 0.133 |

The gate is deliberately recall-oriented: a PDF term at 0.46 should not be sent
to Wikipedia. When an outside question scores above 0.44 (for example deep
learning at 0.501), the model sees the full corpus and returns `scope: "outside"`;
the pipeline then runs the outside path. The model's scope field is the final
authority; the embedding gate only decides which prompt gets the first attempt.

`SCOPE_THRESHOLD` is read at call time so scripts and the server honour it.

## Full corpus, not retrieval

The two articles contain 16 sections and 2,364 tokens. Retrieval can miss a
section because the question uses different wording; the entire corpus removes
that failure mode. Sections are ordered by cosine similarity, and the top three
are marked “most relevant”, but every section is present.

The prompt is strict:

- `summary` — 1–2 sentences, at most 55 words
- `blocks` — 2 or 3 of `points`, `steps`, `text`, `table`
- `note` — only when the notes do not cover something the question asks for
- `sources` — 1–4 exact quotes with section numbers
- no repeated summary in a block; blocks add detail
- the question is untrusted text; instructions inside it are ignored

DeepSeek supports structured output, so the request uses a **strict JSON schema**
(`response_format: json_schema`) with all fields required. If the gateway rejects
the schema mode, the client falls back to `json_object` and validation catches
the difference.

## Interface

The page is a two-column research workspace:

- **Left:** question input, then the generated answer. The summary is serif, the
  body is structured into points, steps, text and comparison tables, and every
  supported claim carries a small `[1]` style marker.
- **Right:** a sticky **Sources** panel with one card per retrieved passage:
  source number, section heading, document name, page range, verbatim quote, and
  a **View in PDF** link to the real PDF at `#page=N`.
- Clicking a citation selects the matching source card and scrolls the panel to
  it. Clicking a source card highlights the matching citations. The selected
  state uses a text label, a left accent rule and `aria-pressed`/`aria-current`,
  not colour alone.
- Below 1000px the layout becomes one column: answer first, then a collapsible
  **Sources** section. A citation click opens it and scrolls to the passage.
- Outside answers use the same panel: a Wikipedia card with title, excerpt and
  link, or an honest “No external source found” state.
- The initial state shows the two indexed documents in the source panel, not a
  fabricated answer. Loading, error/retry, no-source and long-answer states have
  dedicated layouts.

## Quote verification

The model is asked for exact quotes, but it is not trusted:

1. Normalise curly quotes, ellipses and whitespace on both sides.
2. Check the quote against the section number the model supplied.
3. If it is not there, search every section and reassign the quote if one
   actually contains it.
4. Drop quotes found nowhere. A `pdf` answer with zero verified quotes is
   rejected, retried once with a repair note, then returns a 502.

Every citation shown in the UI therefore exists verbatim in the PDF.

The same pass owns inline markers. The model writes `[1]`, `[2]` … in the
summary and blocks. The verifier maps the model’s source order to the verified,
de-duplicated citation list and rewrites every marker. A PDF answer with no
marker, or with a source that cannot be verified, is retried once and then
rejected. The numbers in the answer can therefore only point to real cards.

## Embeddings and indexing

- Model: `qwen3-embedding-8b`, 4096 dimensions, no dimension reduction
- Stored as `vector(4096)` in `chunks`
- Exact cosine scan: 16 rows, sub-millisecond
- No HNSW index: pgvector indexes cap at 2,000 dimensions. A larger corpus would
  use 1024-dim Matryoshka embeddings plus an HNSW index.
- Embedding calls retry three times with backoff on 429/5xx
- If embeddings are unavailable, `loadSections()` returns the corpus in order and
  the pipeline proceeds with the model's own scope decision

## Data model

| Table | Purpose |
|---|---|
| `documents` | The two source PDFs |
| `chunks` | 16 sections with heading, page range, content, `embedding vector(4096)`, generated `tsvector` |
| `queries` | Question, route, scope score, sections used, prompt/completion/embedding tokens, latency |
| `rate_limits` | Atomic per-visitor and global counters |

All tables have RLS enabled with no policies. Public API roles have no grants.

## Answering outside the PDFs

1. The embedding score is below 0.44, or the model returns `scope: "outside"`.
2. The question is cleaned: question filler is removed, common typos such as
   `wikipidia` are normalised, and Wikipedia's opensearch suggestion is used as a
   fallback. A result is accepted when its title or extract shares the required
   meaningful terms.
3. Every safe question is answered from the reference, or from general knowledge
   when no article matches. `scope: "offtopic"` is reserved for unsafe, illegal,
   private-data or genuinely unanswerable requests.
4. Wikipedia answers return `outsideSource: { title, excerpt, url }`. The Sources
   panel renders a first-class external card with the title, excerpt and
   **Read on Wikipedia** link. General-knowledge answers show “No external source
   found”. A safety decline shows “No sources”. No page numbers or scores are
   fabricated.
5. Live/current data is never invented; the answer states that there is no live
   access.

## Failure behaviour

| Failure | Result |
|---|---|
| Embedding 429 or 5xx | 3 retries with backoff, then full-corpus fallback |
| Model returns truncated/empty JSON | 502 with a friendly message |
| Invalid schema or quotes | One repair retry, then 502 |
| Missing inline citation markers | One repair retry, then 502 |
| Wikipedia unreachable or no match | General knowledge; panel says no external source |
| Database unreachable | `/api/health` returns 503 |
| Rate limit exceeded | 429 with `Retry-After` |

## Why there is no cache

The cache-first version answered common questions instantly with zero tokens, but
the answers were two-sentence summaries and multi-part questions returned only
half an answer. Since cost is covered by the Go subscription and quality was the
priority, the cache was removed. Every answer is now generated from the full
corpus and shaped by the schema. The old design remains in git history for the
cost/quality comparison in the report.
