# Marginalia — retrieval evaluation

Generated: 2026-12-13T17:41:16.505Z

Corpus: 2 PDFs, 16 sections, 2364 tokens. Cache: 200 fixed questions.

## Summary

| Route | Passed | Total | Accuracy |
|---|---:|---:|---:|
| Cache (instant, 0 tokens) | 16 | 16 | 100.0% |
| PDF retrieval | 6 | 6 | 100.0% |
| Outside the PDFs | 8 | 8 | 100.0% |
| **Overall** | **30** | **30** | **100.0%** |

## Token estimate

Sending both PDFs on every question costs about 2584 tokens.
Measured routing for this set costs 5464 tokens, a saving of **93.0%**
(77520 naive → 5464 actual).

Cache hits spend zero tokens. Paper-only answers send 3 sections.

## Per-question results

| # | Question | Expected | Predicted | Result |
|---:|---|---|---|---|
| 1 | What is supervised learning? | cache:sup-01 | cache:sup-01 | pass |
| 2 | What is clustering? | cache:uns-09 | cache:uns-09 | pass |
| 3 | Define unsupervised learning. | cache:uns-01 | cache:uns-01-v1 | pass |
| 4 | What is the difference between classification and regression? | cache:sup-09 | cache:sup-09 | pass |
| 5 | What is SVM? | cache:sup-20 | cache:sup-20 | pass |
| 6 | What is KNN? | cache:sup-21 | cache:sup-21-v1 | pass |
| 7 | What is PCA? | cache:uns-22 | cache:uns-22 | pass |
| 8 | What is DBSCAN? | cache:uns-13 | cache:uns-13 | pass |
| 9 | What are the problems with unsupervised learning? | cache:uns-31 | cache:uns-31-v3 | pass |
| 10 | What are the benefits of supervised learning? | cache:sup-28 | cache:sup-28-v3 | pass |
| 11 | What is clustering used for? | cache:uns-10 | cache:uns-10 | pass |
| 12 | What is supervised learning used for? | cache:sup-30 | cache:sup-30-v1 | pass |
| 13 | What is the difference between supervised and unsupervised learning? | cache:cmp-01 | cache:cmp-01 | pass |
| 14 | What is the apriori algorithm? | cache:uns-17 | cache:uns-17 | pass |
| 15 | What are the inputs and output of Figure B? | pdf:Types of Supervised Learning | pdf:Types of Supervised Learning | pass |
| 16 | What percentage of data is used for training? | pdf:Working of Supervised Machine Learning | pdf:Working of Supervised Machine Learning | pass |
| 17 | Which supervised algorithm is simple and widely used? | cache:sup-16 | cache:sup-16-v3 | pass |
| 18 | What is customer churn prediction? | pdf:Examples | pdf:Examples | pass |
| 19 | What is text clustering used for? | cache:uns-25 | cache:uns-25-v3 | pass |
| 20 | How does the algorithm group animals without tags? | pdf:Working of Unsupervised Learning | pdf:Working of Unsupervised Learning | pass |
| 21 | What does the output stage of unsupervised learning show? | pdf:Unsupervised Machine Learning | pdf:Unsupervised Machine Learning | pass |
| 22 | What is the input of the wind speed example? | pdf:Types of Supervised Learning | pdf:Types of Supervised Learning | pass |
| 23 | What is reinforcement learning? | outside: | outside:no matching section | pass |
| 24 | What is a neural network? | outside: | outside:no matching section | pass |
| 25 | Who won the world cup in 2022? | outside: | outside:no matching section | pass |
| 26 | What is the capital of France? | outside: | outside:no matching section | pass |
| 27 | How do I bake bread? | outside: | outside:no matching section | pass |
| 28 | What is quantum computing? | outside: | outside:no matching section | pass |
| 29 | Explain deep learning. | outside: | outside:no matching section | pass |
| 30 | What is generative AI? | outside: | outside:no matching section | pass |

## Scope

This evaluation checks **routing** — cache hit, section choice, and outside gating.
It does not score answer wording or groundedness, which requires live model calls.
