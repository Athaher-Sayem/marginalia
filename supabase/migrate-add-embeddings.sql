-- Additive migration for the full-context architecture.
-- Safe to run while the cache-first deployment is still live:
-- it only adds columns and the vector extension.

create extension if not exists vector;

alter table chunks add column if not exists embedding vector(4096);

comment on column chunks.embedding is
  'Qwen3-Embedding-8B, 4096 dimensions. Exact cosine scan; pgvector indexes cap at 2000 dimensions.';

alter table queries add column if not exists scope_score real;
alter table queries add column if not exists sections_used int not null default 0;
alter table queries add column if not exists embedding_tokens int not null default 0;
