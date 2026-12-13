# Academic report notes

This file collects the material needed to write up the project. Numbers come from
`eval/report.md` and live API measurements on the seeded database.

## Suggested title

**Marginalia: a cost-aware retrieval-augmented question answering system over a
small machine learning corpus**

## Problem

Students repeatedly ask the same questions about a small set of course notes.
Sending the full corpus to a language model on every question is wasteful when the
corpus is only ~2,400 tokens, and it gives no traceable source. The system must:

1. answer only from the supplied PDFs, with a visible source passage;
2. answer common questions without invoking the model at all;
3. label answers that come from outside the PDFs;
4. run on free hosting.

## Approach

Three tiers, cheapest first:

1. **Pre-generated answer cache** — 70 reviewed answers plus 130 rephrasings,
   matched with a hybrid of trigram similarity and stem coverage.
2. **Section retrieval** — 16 heading-based sections ranked by PostgreSQL
   full-text search; only the top three are sent to the model with a strict
   “answer only from these excerpts” instruction.
3. **Outside path** — free Wikipedia lookup with a title-relevance gate, otherwise
   general model knowledge; off-topic questions are declined.

A material decision is **not** using embeddings. The corpus is small enough that
lexical retrieval plus curated variants reaches 100% on the routing set, and cache
hits need no embedding call at all.

## Implementation

| Component | Choice |
|---|---|
| Frontend | Next.js 16 App Router, TypeScript, hand-written CSS |
| Hosting | Vercel Hobby, functions pinned to Sydney |
| Database | Supabase Postgres Free, `pg_trgm`, generated `tsvector` columns |
| Model | `deepseek-v4.1-flash` via OpenCode Go’s OpenAI-compatible endpoint |
| External source | Wikipedia REST API (no key) |
| Tests | Vitest, 22 unit tests |
| Evaluation | 30-question golden set, route + heading accuracy |

Live deployment: <https://marginalia-henna.vercel.app>

Safety and operational details: RLS with no policies, hashed IP rate limiting,
prompt-injection instructions, input validation, 30 s route limit, `after()`
logging that does not delay responses.

## Results

| Metric | Result |
|---|---|
| Cache routing accuracy | 16/16 (100%) |
| PDF section selection | 6/6 (100%) |
| Outside / off-topic gating | 8/8 (100%) |
| Overall routing accuracy | **30/30 (100%)** |
| Tokens, naive full-corpus prompting | 77,520 |
| Tokens, three-tier routing | 5,464 |
| Token saving | **93.0%** |
| Unit tests | 22/22 passing |
| Corpus | 2 PDFs, 8 pages, 1,764 words, 2,364 tokens |
| Cache | 200 fixed entries, 0 tokens per hit |

Live per-route measurements: PDF answer 862 tokens, Wikipedia answer 423 tokens,
off-topic decline 246 tokens, cache hit 0 tokens.

## Discussion points

- **Why the cache is the main lever.** In a small corpus, retrieval saves tokens on
  misses but the cache removes the call entirely. 200 entries cover the question
  space with rephrasings, not just exact matches.
- **Why keyword retrieval is defensible.** With 16 sections, full-text ranking is
  precise and auditable. A two-term minimum on the fallback prevents incidental
  words (“network”, “won”) from creating false retrievals.
- **Why negative constraints need explicit rules.** Trigram similarity scores
  “supervised” and “unsupervised” as nearly identical. A SQL polarity guard is
  necessary; similarity alone is not a semantic model.
- **Why labelling matters.** An outside answer is useful only if the user can see
  that it did not come from the notes. The UI changes both the badge and the
  source panel.

## Threats to validity

- The golden set was written by the same author as the cache; it measures intended
  routing, not independent answer quality.
- Answer wording is produced by a model and is not automatically fact-checked;
  grounding is enforced by prompt and by the `grounded` flag, not formally proven.
- Token figures for retrieval answers are estimates from prompt construction; live
  values come from the API usage fields.
- The cache is fixed, so coverage of unseen phrasings is bounded by the variants.

## Future work

- Add dense retrieval with `qwen3-embedding-8b` and measure whether it improves
  paraphrases enough to justify the extra call.
- Learn cache entries from successful grounded answers, with a review queue.
- Add answer-level evaluation (faithfulness, citation correctness) using a second
  model as judge.
- Support more PDFs with per-document weights and section-level access control.

## References

1. GeeksforGeeks, *Supervised Machine Learning* (PDF supplied with the project).
2. GeeksforGeeks, *Unsupervised Machine Learning* (PDF supplied with the project).
3. PostgreSQL Global Development Group, *Full Text Search* and *pg_trgm*.
4. OpenCode, *Go* and *Console API* documentation (`opencode.ai/docs`).
5. Wikimedia Foundation, *Wikipedia REST API* and *MediaWiki API*.
6. Next.js documentation, *Route Handlers* and *after()*.
