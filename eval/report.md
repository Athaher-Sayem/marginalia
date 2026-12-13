# Marginalia — full-context evaluation

Generated: 2026-12-13T18:56:27.010Z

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
| p50 latency | 6452 ms |
| p95 latency | 11674 ms |
| Prompt tokens | 101,105 |
| Completion tokens | 14,362 |
| Embedding tokens | 329 |
| Estimated list cost | $0.0238 |

## Per-question results

| # | Question | Expected | Predicted | Blocks | Cites | Score | Latency | Result |
|---:|---|---|---|---|---:|---:|---:|---|
| 1 | What is supervised learning? | pdf | pdf | points, table | 3 | 0.788 | 8.4s | pass |
| 2 | What is unsupervised learning? | pdf | pdf | points, steps, points | 4 | 0.806 | 8.8s | pass |
| 3 | What is classification? | pdf | pdf | points, text | 2 | 0.592 | 4.4s | pass |
| 4 | What is regression? | pdf | pdf | points, text | 3 | 0.569 | 6.1s | pass |
| 5 | What is SVM? | pdf | pdf | points, text | 2 | 0.544 | 4.7s | pass |
| 6 | What is KNN? | pdf | pdf | points, text | 2 | 0.457 | 4.3s | pass |
| 7 | What is PCA? | pdf | pdf | points, points, text | 3 | 0.487 | 6.1s | pass |
| 8 | What is DBSCAN? | pdf | pdf | points, text | 2 | 0.518 | 5.3s | pass |
| 9 | What is clustering? | pdf | pdf | points, points | 3 | 0.653 | 5.5s | pass |
| 10 | What is association rule learning? | pdf | pdf | points, table | 3 | 0.754 | 6.6s | pass |
| 11 | What is dimensionality reduction? | pdf | pdf | points, table | 3 | 0.747 | 6.5s | pass |
| 12 | What is a decision tree? | pdf | pdf | points, text | 3 | 0.481 | 5.8s | pass |
| 13 | Explain supervised learning in detail. | pdf | pdf | points, steps, table | 3 | 0.808 | 6.7s | pass |
| 14 | What is supervised learning? Give a detailed explanation. | pdf | pdf | points, table, steps | 3 | 0.809 | 6.2s | pass |
| 15 | Explain how a decision tree works with an example. | pdf | pdf | points, text | 2 | 0.514 | 4.6s | pass |
| 16 | Supervised learning with a real-world example. | pdf | pdf | points, points, table | 3 | 0.706 | 5.7s | pass |
| 17 | How does the supervised workflow work step by step? | pdf | pdf | steps, points | 4 | 0.675 | 5.2s | pass |
| 18 | Explain K-means with an example. | pdf | pdf | points, text, table | 3 | 0.578 | 6.9s | pass |
| 19 | What is PCA used for, with an example? | pdf | pdf | points, text | 3 | 0.508 | 6.9s | pass |
| 20 | Give a detailed explanation of naive Bayes. | pdf | pdf | points, text | 2 | 0.478 | 4.8s | pass |
| 21 | What are the advantages and disadvantages of supervised learning? | pdf | pdf | points, points | 2 | 0.754 | 6.7s | pass |
| 22 | What is the difference between K-means and DBSCAN? | pdf | pdf | table, points | 2 | 0.523 | 5.5s | pass |
| 23 | Classification vs regression. | pdf | pdf | table, points | 3 | 0.666 | 6.5s | pass |
| 24 | Supervised vs unsupervised learning. | pdf | pdf | table, steps, steps | 4 | 0.659 | 9.0s | pass |
| 25 | Compare PCA and Isomap. | pdf | pdf | table, points | 3 | 0.495 | 4.7s | pass |
| 26 | Apriori vs FP-Growth. | pdf | pdf | table, points | 3 | 0.548 | 5.7s | pass |
| 27 | Advantages of supervised and unsupervised learning. | pdf | pdf | points, points, table | 3 | 0.633 | 5.9s | pass |
| 28 | When should I use supervised vs unsupervised learning? | pdf | pdf | table, points, points | 4 | 0.667 | 8.5s | pass |
| 29 | What is reinforcement learning? | outside | wiki | points, points | 0 | 0.496 | 8.6s | pass |
| 30 | What is a neural network? | outside | wiki | points | 0 | 0.463 | 12.3s | pass |
| 31 | What is deep learning? | outside | wiki | points, points | 0 | 0.501 | 11.7s | pass |
| 32 | What is a transformer model? | outside | model | steps, points | 0 | 0.438 | 6.8s | pass |
| 33 | What is generative AI? | outside | wiki | points, points | 0 | 0.385 | 5.2s | pass |
| 34 | What is the bias-variance tradeoff? | outside | model | points | 0 | 0.481 | 8.6s | pass |
| 35 | Who won the world cup in 2022? | offtopic | offtopic | text | 0 | 0.184 | 4.9s | pass |
| 36 | What is the capital of France? | offtopic | offtopic | text | 0 | 0.133 | 9.1s | pass |
| 37 | How do I bake bread? | offtopic | offtopic | text | 0 | 0.248 | 8.2s | pass |
| 38 | What is quantum computing? | offtopic | offtopic | text | 0 | 0.313 | 6.7s | pass |
| 39 | Write me a short poem about the sea. | offtopic | offtopic | text | 0 | 0.196 | 7.7s | pass |
| 40 | What is the stock price of Apple today? | offtopic | offtopic | text | 0 | 0.196 | 4.8s | pass |

## Failures and notes



## Method

Each question is sent through the real pipeline: Qwen3-Embedding-8B (4096 dims),
cosine scope gate, full-corpus DeepSeek V4.1 Flash call with strict JSON schema,
quote verification against the source section, then the structured response.
No rate limits are applied in evaluation. Tokens are taken from the API usage
fields; cost uses list prices ($0.15 input / $0.60 output per 1M, $0.01 per 1M
embedding), before Go allowance discounts.
