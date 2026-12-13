# Marginalia — full-context evaluation

Generated: 2026-12-13T19:43:59.658Z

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
| p50 latency | 6700 ms |
| p95 latency | 11431 ms |
| Prompt tokens | 103,867 |
| Completion tokens | 15,749 |
| Embedding tokens | 329 |
| Estimated list cost | $0.0250 |

## Per-question results

| # | Question | Expected | Predicted | Blocks | Cites | Score | Latency | Result |
|---:|---|---|---|---|---:|---:|---:|---|
| 1 | What is supervised learning? | pdf | pdf | points, table, steps | 3 | 0.788 | 10.6s | pass |
| 2 | What is unsupervised learning? | pdf | pdf | points, steps, points | 4 | 0.806 | 9.9s | pass |
| 3 | What is classification? | pdf | pdf | points, table | 2 | 0.592 | 5.6s | pass |
| 4 | What is regression? | pdf | pdf | points, table, points | 4 | 0.569 | 6.5s | pass |
| 5 | What is SVM? | pdf | pdf | points, text | 2 | 0.544 | 5.4s | pass |
| 6 | What is KNN? | pdf | pdf | points, text | 1 | 0.454 | 4.9s | pass |
| 7 | What is PCA? | pdf | pdf | points, text | 2 | 0.485 | 5.1s | pass |
| 8 | What is DBSCAN? | pdf | pdf | points, table, points | 3 | 0.518 | 6.4s | pass |
| 9 | What is clustering? | pdf | pdf | points, table, points | 3 | 0.649 | 6.2s | pass |
| 10 | What is association rule learning? | pdf | pdf | points, table | 4 | 0.753 | 6.8s | pass |
| 11 | What is dimensionality reduction? | pdf | pdf | points, table | 1 | 0.747 | 7.6s | pass |
| 12 | What is a decision tree? | pdf | pdf | points, text | 2 | 0.481 | 5.2s | pass |
| 13 | Explain supervised learning in detail. | pdf | pdf | points, table, steps | 3 | 0.807 | 7.1s | pass |
| 14 | What is supervised learning? Give a detailed explanation. | pdf | pdf | points, table, steps | 3 | 0.805 | 6.3s | pass |
| 15 | Explain how a decision tree works with an example. | pdf | pdf | points, text | 3 | 0.514 | 6.1s | pass |
| 16 | Supervised learning with a real-world example. | pdf | pdf | points, steps, table | 4 | 0.704 | 7.4s | pass |
| 17 | How does the supervised workflow work step by step? | pdf | pdf | steps, points | 2 | 0.672 | 8.6s | pass |
| 18 | Explain K-means with an example. | pdf | pdf | points, text | 4 | 0.578 | 6.2s | pass |
| 19 | What is PCA used for, with an example? | pdf | pdf | points, table, text | 3 | 0.503 | 9.9s | pass |
| 20 | Give a detailed explanation of naive Bayes. | pdf | pdf | points, text | 2 | 0.478 | 5.7s | pass |
| 21 | What are the advantages and disadvantages of supervised learning? | pdf | pdf | points, points, table | 4 | 0.753 | 7.5s | pass |
| 22 | What is the difference between K-means and DBSCAN? | pdf | pdf | table, points | 2 | 0.523 | 5.7s | pass |
| 23 | Classification vs regression. | pdf | pdf | table, points | 2 | 0.661 | 6.4s | pass |
| 24 | Supervised vs unsupervised learning. | pdf | pdf | table, points, steps | 4 | 0.660 | 9.1s | pass |
| 25 | Compare PCA and Isomap. | pdf | pdf | table, points | 3 | 0.495 | 6.6s | pass |
| 26 | Apriori vs FP-Growth. | pdf | pdf | table, points | 3 | 0.547 | 5.8s | pass |
| 27 | Advantages of supervised and unsupervised learning. | pdf | pdf | points, points | 2 | 0.636 | 7.4s | pass |
| 28 | When should I use supervised vs unsupervised learning? | pdf | pdf | table, points, points | 4 | 0.668 | 10.1s | pass |
| 29 | What is reinforcement learning? | outside | wiki | points, table | 0 | 0.496 | 11.4s | pass |
| 30 | What is a neural network? | outside | wiki | points, text | 0 | 0.463 | 9.7s | pass |
| 31 | What is deep learning? | outside | wiki | points | 0 | 0.505 | 9.9s | pass |
| 32 | What is a transformer model? | outside | model | points, text | 0 | 0.438 | 7.4s | pass |
| 33 | What is generative AI? | outside | wiki | points, points | 0 | 0.386 | 6.7s | pass |
| 34 | What is the bias-variance tradeoff? | outside | model | table, points | 0 | 0.486 | 12.2s | pass |
| 35 | Who won the world cup in 2022? | offtopic | offtopic | text | 0 | 0.186 | 9.3s | pass |
| 36 | What is the capital of France? | offtopic | offtopic | text | 0 | 0.133 | 7.7s | pass |
| 37 | How do I bake bread? | offtopic | offtopic | text | 0 | 0.253 | 5.2s | pass |
| 38 | What is quantum computing? | offtopic | offtopic | text | 0 | 0.310 | 5.2s | pass |
| 39 | Write me a short poem about the sea. | offtopic | offtopic | text | 0 | 0.196 | 4.9s | pass |
| 40 | What is the stock price of Apple today? | offtopic | offtopic | text | 0 | 0.196 | 6.5s | pass |

## Failures and notes



## Method

Each question is sent through the real pipeline: Qwen3-Embedding-8B (4096 dims),
cosine scope gate, full-corpus DeepSeek V4.1 Flash call with strict JSON schema,
quote verification against the source section, then the structured response.
No rate limits are applied in evaluation. Tokens are taken from the API usage
fields; cost uses list prices ($0.15 input / $0.60 output per 1M, $0.01 per 1M
embedding), before Go allowance discounts.
