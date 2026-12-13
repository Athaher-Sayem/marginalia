# Cost analysis

## Corpus

| Measure | Value |
|---|---|
| PDFs | 2 |
| Pages | 8 |
| Words | 1,764 |
| Sections | 16 |
| Corpus tokens (sum of sections) | 2,364 |

The whole corpus fits in one prompt. The cache is what makes repeated questions
free; retrieval is what keeps misses small and citations precise.

## Token model

`PROMPT_TOKENS = 220` covers the system prompt, instructions and the question.

| Route | Prompt | Context | Completion | Approx. total |
|---|---:|---:|---:|---:|
| Cache hit | 0 | 0 | 0 | **0** |
| PDF answer (3 sections) | 220 | ~440 | ~120 | **~780** |
| Wikipedia answer | 220 | ~150 | ~120 | **~490** |
| General knowledge | 220 | 0 | ~100 | **~320** |

Live measurements from this deployment (from the API’s usage fields):

- PDF answer, 3 sections: **862 tokens**
- Wikipedia answer: **423 tokens**
- Off-topic decline: **246 tokens**

## Measured result

The 30-question golden set splits into 16 cache hits, 6 PDF answers and 8 outside
questions:

```
naive:   30 × (2,364 corpus + 220 prompt) = 77,520 tokens
actual:  16 × 0 + 6 × PDF + 8 × outside    =  5,464 tokens
saving:  93.0%
```

The full table is in [`../eval/report.md`](../eval/report.md). The numbers are
routing-based estimates: cache hits are exactly zero, retrieval answers are
estimated from the section text plus the prompt. Live per-request usage is read
from `usage.prompt_tokens` and `usage.completion_tokens` and returned in the API
response; it is kept out of the reading interface.

## Sensitivity

| Traffic mix (cache / PDF / outside) | Tokens per question | Saving vs naive |
|---|---:|---:|
| 100 / 0 / 0 | 0 | 100% |
| 70 / 20 / 10 | 170 | 93.4% |
| 50 / 30 / 20 | 270 | 89.6% |
| 0 / 100 / 0 | 780 | 69.8% |
| 0 / 0 / 100 | 490 | 81.0% |

Even with no cache hits, sending three sections instead of both PDFs removes
about 70% of input tokens.

## Why the cache is the main lever

- A cache hit costs one database lookup and **zero model tokens**.
- 200 entries cover 70 distinct answers plus 130 rephrasings, so the same answer
  is reachable through many wordings.
- The cache does not grow at runtime by design, so cost is predictable and
  content cannot drift silently.

## Operational cost

| Resource | Free tier | This project |
|---|---|---|
| Vercel Hobby | 100 GB-hours, 100k invocations | A handful of function calls per session |
| Supabase Free | 500 MB database | 16 sections + 200 Q&A rows (well under 1 MB) |
| Wikipedia API | No key, rate-limited | One search + one summary per outside question |
| OpenCode Go | Subscription allowance | Cache hits spend nothing; misses use one short call |

Set `RATE_VISITOR_LIMIT` and `RATE_GLOBAL_LIMIT` in the environment to cap worst-case
spend. Defaults are 20 per visitor per hour and 300 per day globally.
