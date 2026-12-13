# Marginalia — full-context evaluation

Generated: 2026-12-13T20:14:42.843Z

Corpus: 2 PDFs, 16 sections, 2,364 tokens. Architecture: 4096-dim embeddings,
scope gate at 0.50, full corpus on every generated answer, no answer cache.

## Summary

| Metric | Result |
|---|---:|
| Overall pass | **40/40** |
| Route accuracy | 40/40 |
| Structured schema valid | 40/40 |
| All requested parts present | 40/40 |
| Notes present when required | 40/40 |
| p50 latency | 6809 ms |
| p95 latency | 11767 ms |
| Prompt tokens | 108,826 |
| Completion tokens | 16,706 |
| Embedding tokens | 324 |
| Estimated list cost | $0.0264 |

## Per-question results

| # | Question | Expected | Predicted | Blocks | Cites | Score | Latency | Result |
|---:|---|---|---|---|---:|---:|---:|---|
| 1 | What is supervised learning? | pdf | pdf | points, table, steps | 4 | 0.788 | 9.9s | pass |
| 2 | What is unsupervised learning? | pdf | pdf | points, steps, points | 4 | 0.806 | 8.6s | pass |
| 3 | What is classification? | pdf | pdf | points, table, points | 2 | 0.592 | 6.9s | pass |
| 4 | What is regression? | pdf | pdf | points, text | 3 | 0.569 | 6.3s | pass |
| 5 | What is SVM? | pdf | pdf | points, text | 3 | 0.543 | 5.6s | pass |
| 6 | What is KNN? | pdf | pdf | points, text | 2 | 0.454 | 5.6s | pass |
| 7 | What is PCA? | pdf | pdf | points, table, points | 4 | 0.485 | 7.6s | pass |
| 8 | What is DBSCAN? | pdf | pdf | points, text | 1 | 0.518 | 5.2s | pass |
| 9 | What is clustering? | pdf | pdf | points, table, points | 3 | 0.649 | 6.3s | pass |
| 10 | What is association rule learning? | pdf | pdf | points, table | 3 | 0.754 | 7.4s | pass |
| 11 | What is dimensionality reduction? | pdf | pdf | points, table | 4 | 0.744 | 6.1s | pass |
| 12 | What is a decision tree? | pdf | pdf | points, text | 3 | 0.481 | 6.7s | pass |
| 13 | Explain supervised learning in detail. | pdf | pdf | points, table, steps | 3 | 0.808 | 7.4s | pass |
| 14 | What is supervised learning? Give a detailed explanation. | pdf | pdf | points, table, steps | 3 | 0.805 | 6.9s | pass |
| 15 | Explain how a decision tree works with an example. | pdf | pdf | points, text | 2 | 0.518 | 6.0s | pass |
| 16 | Supervised learning with a real-world example. | pdf | pdf | points, steps, table | 4 | 0.706 | 7.0s | pass |
| 17 | How does the supervised workflow work step by step? | pdf | pdf | steps, points | 2 | 0.675 | 6.8s | pass |
| 18 | Explain K-means with an example. | pdf | pdf | points, text, steps | 4 | 0.578 | 7.2s | pass |
| 19 | What is PCA used for, with an example? | pdf | pdf | points, text | 1 | 0.503 | 6.4s | pass |
| 20 | Give a detailed explanation of naive Bayes. | pdf | pdf | points, text | 2 | 0.478 | 5.2s | pass |
| 21 | What are the advantages and disadvantages of supervised learning? | pdf | pdf | points, points, text | 3 | 0.754 | 7.4s | pass |
| 22 | What is the difference between K-means and DBSCAN? | pdf | pdf | table, points | 2 | 0.521 | 5.2s | pass |
| 23 | Classification vs regression. | pdf | pdf | table, points, points | 4 | 0.666 | 8.1s | pass |
| 24 | Supervised vs unsupervised learning. | pdf | pdf | table, points, points | 4 | 0.660 | 8.5s | pass |
| 25 | Compare PCA and Isomap. | pdf | pdf | table, points | 3 | 0.498 | 4.8s | pass |
| 26 | Apriori vs FP-Growth. | pdf | pdf | table, points | 2 | 0.548 | 5.7s | pass |
| 27 | Advantages of supervised and unsupervised learning. | pdf | pdf | points, points, table | 3 | 0.636 | 6.7s | pass |
| 28 | When should I use supervised vs unsupervised learning? | pdf | pdf | points, points, table | 4 | 0.667 | 9.1s | pass |
| 29 | What is reinforcement learning? | outside | wiki | points, points | 0 | 0.496 | 9.9s | pass |
| 30 | What is a neural network? | outside | wiki | table | 0 | 0.463 | 9.6s | pass |
| 31 | What is deep learning? | outside | wiki | points | 0 | 0.505 | 9.5s | pass |
| 32 | What is a transformer model? | outside | wiki | points | 0 | 0.441 | 9.8s | pass |
| 33 | What is generative AI? | outside | wiki | points | 0 | 0.385 | 5.5s | pass |
| 34 | What is the bias-variance tradeoff? | outside | wiki | points | 0 | 0.486 | 14.6s | pass |
| 35 | What is Wikipedia? | outside | wiki | points | 0 | 0.285 | 5.6s | pass |
| 36 | Who won the world cup in 2022? | outside | wiki | points | 0 | 0.186 | 5.6s | pass |
| 37 | What is the capital of France? | outside | wiki | text, text | 0 | 0.133 | 11.8s | pass |
| 38 | How do I bake bread? | outside | wiki | steps | 0 | 0.253 | 5.9s | pass |
| 39 | What is quantum computing? | outside | wiki | points | 0 | 0.310 | 5.4s | pass |
| 40 | What is the stock price of Apple today? | outside | wiki | text | 0 | 0.190 | 5.7s | pass |

## Failures and notes



## Method

Each question is sent through the real pipeline: Qwen3-Embedding-8B (4096 dims),
cosine scope gate, full-corpus DeepSeek V4.1 Flash call with strict JSON schema,
quote verification against the source section, then the structured response.
No rate limits are applied in evaluation. Tokens are taken from the API usage
fields; cost uses list prices ($0.15 input / $0.60 output per 1M, $0.01 per 1M
embedding), before Go allowance discounts.
