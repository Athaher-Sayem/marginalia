# Cost analysis

## Corpus

| Measure | Value |
|---|---|
| PDFs | 2 |
| Pages | 8 |
| Sections | 16 |
| Words | 1,764 |
| Corpus tokens | 2,364 |

## Per-question model

| Component | Tokens |
|---|---:|
| Full corpus | ~2,364 |
| System prompt + schema | ~500 |
| Question | ~20 |
| **Input total** | **~2,900** |
| Summary + 2–3 blocks + sources | ~300–450 |
| **Output total** | **~350** |

At list prices ($0.15 input / $0.60 output per 1M):

- input: 2,900 × $0.15 / 1M = **$0.000435**
- output: 350 × $0.60 / 1M = **$0.000210**
- embedding: ~10 tokens × $0.01 / 1M = **$0.0000001**
- **total ≈ $0.00065 per answer**

The Go allowance covers the subscription; this is the equivalent list cost.

## Measured 40-question evaluation

| Metric | Result |
|---|---:|
| Prompt tokens | 101,105 |
| Completion tokens | 14,362 |
| Embedding tokens | 329 |
| Estimated list cost | **$0.0238** |
| Average per question | **$0.0006** |
| p50 latency | 6.45 s |
| p95 latency | 11.67 s |

Two outside questions required a second model call (the PDF attempt returned
`scope: outside`), which is why the input average is slightly above the model.

## Volume

| Volume | Estimated cost |
|---|---:|
| 1 question | ~$0.0006 |
| 100 questions | ~$0.06 |
| 1,000 questions | ~$0.60 |
| 10,000 questions | ~$6.00 |
| 300/day for a month | ~$5.40 |

The global 300/day cap is abuse protection, not a budget constraint. At this
size a full month at the cap costs less than $6 in list-price terms.

## Cache-first vs full-context

| | Cache-first prototype | Full-context (current) |
|---|---|---|
| Answer source | 200 pre-written entries | Generated every time |
| Common question | 0 tokens, instant | ~$0.0006, 5–8 s |
| Deep / comparison question | often one-sided | full corpus, 2–3 blocks |
| Token saving vs naive | ~93% | ~0% (full corpus) |
| Answer depth | 2 sentences | summary + blocks + table/steps |
| Failure mode | thin or partial answers | slower |

The cache was removed on the quality-first decision. The prototype remains in git
history and in the report as a measured ablation.

## Why send the whole corpus

2,364 tokens is small. Retrieval failures cost more in answer quality than the
full corpus costs in tokens. Sending everything removes the top-3 recall problem
and lets the model compare sections (advantages vs disadvantages, K-means vs
DBSCAN) without a second retrieval step.

## Free tiers

| Resource | Free tier | This project |
|---|---|---|
| Vercel Hobby | 100 GB-hours, 100k invocations | A few function calls per session |
| Supabase Free | 500 MB database | 16 sections + vectors (~300 KB) + logs |
| Wikipedia API | No key | One search + one summary per outside question |
| OpenCode Go | Subscription allowance | ~$0.0006 per generated answer |
