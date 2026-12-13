# Academic report notes

Numbers come from `eval/report.md` and the live deployment.

## Suggested title

**Marginalia: full-context structured question answering over a small machine
learning corpus**

## Problem

Students repeatedly ask questions about a small set of course notes. Two failure
modes matter:

1. A retrieval system that sends only three excerpts can miss the section that
   actually answers the question, especially for comparisons.
2. A pre-written answer cache makes common questions cheap but produces short,
   repetitive answers and cannot answer a two-part question.

The goal changed during development from minimising tokens to maximising answer
quality, with cost still bounded.

## Approach

- **Semantic scope gate** — Qwen3-Embedding-8B (4096 dimensions) compares the
  question with all 16 sections. A 0.44 threshold separates in-scope from
  outside questions on this corpus.
- **Full-context generation** — every in-scope question receives the complete
  corpus, ordered by similarity with the top three marked as primary.
- **Structured output** — DeepSeek V4.1 Flash returns a strict JSON schema:
  summary, 2–3 blocks (points, steps, text or comparison table), an optional
  note for missing content, and exact source quotes.
- **Verification** — every quote is checked against the cited section; a wrong
  section number is corrected by searching all sections; a PDF answer with no
  verified quote is regenerated once and then rejected.
- **No cache** — every answer is generated fresh. The earlier cache-first
  prototype is kept in git history as an ablation.

## Implementation

| Component | Choice |
|---|---|
| Frontend | Next.js 16 App Router, TypeScript, hand-written CSS |
| Hosting | Vercel Hobby, functions pinned to Sydney |
| Database | Supabase Postgres Free, pgvector 0.8.2 |
| Embeddings | `qwen3-embedding-8b`, 4096 dimensions, exact cosine scan |
| Answer model | `deepseek-v4.1-flash`, zero data retention, reasoning off |
| Outside source | Wikipedia REST API, cleaned query, external source card, no key |
| Tests | Vitest, 23 unit tests + 28 Playwright UI checks |
| Evaluation | 40 questions: 12 simple, 8 detailed, 8 comparisons, 6 outside-ML, 6 general knowledge |
| Interface | Two-column answer/source workspace with inline citations and PDF links |

Notable engineering decisions:

- **No HNSW index.** pgvector indexes cap at 2,000 dimensions. With 16 sections an
  exact scan is sub-millisecond; a larger corpus would use 1024-dim embeddings
  plus an index.
- **Reasoning off.** `reasoning_effort: "none"` reduced output from ~1,300 to
  ~320 tokens and latency from 14–27 s to 5–8 s while all hard cases still
  passed.
- **Embedding fallback.** If the embedding service is overloaded, the pipeline
  sends the full corpus and lets the model's scope flag decide, instead of
  failing the request.
- **Quote re-mapping.** The model is not trusted with section numbers; the
  validator finds the section that actually contains the quote.

## Results

| Metric | Result |
|---|---|
| Routing accuracy | **40/40 (100%)** |
| Structured schema valid | **40/40 (100%)** |
| All requested parts present | **40/40 (100%)** |
| Missing-content notes present | **40/40 (100%)** |
| UI interaction checks | **28/28 (100%)** |
| p50 latency | 6.81 s |
| p95 latency | 11.77 s |
| Prompt tokens | 108,826 |
| Completion tokens | 16,706 |
| Embedding tokens | 324 |
| Estimated list cost | **$0.0264 for 40 questions** (~$0.0007 each) |

Specific failure cases from the first version now behave correctly:

| Question | Before | Now |
|---|---|---|
| “Supervised learning, detailed explanation” | answered from Wikipedia | PDF, 3 blocks, 3 sources |
| “Advantages and disadvantages” | only disadvantages | two point blocks, both sides |
| “Decision tree with an example” | thin definition | structure blocks + explicit note that the notes have no worked example |
| “K-means vs DBSCAN” | one-sided | comparison table with both |
| “What is Wikipedia?” | off-topic decline, no source | outside answer + Wikipedia title, excerpt and link |
| “What is the capital of France?” | off-topic decline | outside answer + real Wikipedia source card |

## Discussion

- **Quality came from context and structure, not a bigger model.** Only one
  general chat model is available in the workspace. The gains came from sending
  the full corpus, enforcing a schema, and verifying quotes.
- **The scope gate is recall-oriented.** A few outside questions (deep learning,
  reinforcement learning) score near 0.5 and receive a first PDF attempt; the
  model then returns `scope: outside`. This costs one extra call but prevents
  in-scope questions such as KNN (0.457) from being sent to Wikipedia.
- **Outside questions are answered, not refused.** The Wikipedia query is cleaned
  (question filler, typos such as `wikipidia → wikipedia`, opensearch fallback)
  and the source is returned as a first-class card. General-knowledge answers
  honestly show that no external source matched, and live data is stated as
  unavailable rather than invented.
- **Latency is the remaining trade-off.** Removing the cache makes every answer
  5–8 seconds. Streaming the structured response is the natural next step.
- **The cache-first ablation is useful evidence.** 93% token savings looked
  attractive but the answer depth was unacceptable; the comparison makes the
  cost/quality trade explicit.
- **Evidence is part of the interface.** The two-column layout keeps the answer
  and the original passages visible together. Inline markers, source selection
  and page-anchored PDF links turn “cited” from a label into an action. The UI
  suite verifies the selection loop, sticky panel, mobile collapse and retry
  state (28/28).

## Threats to validity

- The golden set was written by the same author as the system. It measures
  intended routing, schema validity, keyword coverage and notes, not independent
  factual correctness.
- Answer wording is model-generated; quote verification proves provenance, not
  that every sentence is a complete summary of the source.
- The scope threshold is calibrated on 40 questions from one small corpus. A
  different corpus would need recalibration.
- Cost figures use list prices, before Go allowance discounts.

## Future work

- Stream the structured answer so the reading state resolves in under a second.
- Add an independent human or model-judge evaluation of faithfulness and depth.
- Add a small runtime memoisation of generated answers for repeated questions.
- Grow the corpus and move to 1024-dim embeddings plus an HNSW index.
- Add a stronger chat model when the workspace exposes one; the interface is
  already model-agnostic.

## References

1. GeeksforGeeks, *Supervised Machine Learning* (supplied PDF).
2. GeeksforGeeks, *Unsupervised Machine Learning* (supplied PDF).
3. PostgreSQL Global Development Group, *pgvector* and *Full Text Search*.
4. OpenCode, *Go* and *Console API* documentation (`opencode.ai/docs`).
5. Wikimedia Foundation, *Wikipedia REST API* and *MediaWiki API*.
6. Next.js documentation, *Route Handlers* and *after()*.
